"""Strict typed OpenAI-compatible provider gateway."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
from collections.abc import Callable
from time import monotonic
from typing import Annotated, Any, TypeVar, cast, get_args, get_origin
from uuid import UUID, uuid4

import httpx
from pydantic import BaseModel

from pelican_town_specials.application.settings import (
    ProviderSettings,
    SecretStore,
)
from pelican_town_specials.domain.common import Language
from pelican_town_specials.domain.dish import DishAnalysis
from pelican_town_specials.domain.errors import AppError
from pelican_town_specials.observability.redaction import redact_text
from pelican_town_specials.persistence.secret_store import ProviderChannel
from pelican_town_specials.providers.contracts import (
    AskGusDesignRequest,
    CanonicalIconComparisonRequest,
    CanonicalIconComparisonResponse,
    CanonicalMatchRequest,
    CanonicalMatchResponse,
    DishAnalysisRequest,
    GeneratedDishCore,
    GeneratedImage,
    ImageGenerationRequest,
    ImageMediaType,
    ImageOperation,
    IngredientVerifierRequest,
    IngredientVerifierResponse,
    validate_ingredient_verifier_response,
)
from pelican_town_specials.providers.prompts.analysis_v1 import (
    analysis_prompt_for,
    context_text_section,
    regeneration_instruction_section,
)
from pelican_town_specials.providers.prompts.ask_gus_v3 import ask_gus_prompt_for
from pelican_town_specials.providers.prompts.canonical_match_v1 import (
    canonical_match_prompt_for,
)
from pelican_town_specials.providers.prompts.icon_similarity_v1 import (
    icon_similarity_prompt_for,
)
from pelican_town_specials.providers.prompts.ingredient_verifier_v1 import (
    ingredient_verifier_prompt,
)
from pelican_town_specials.providers.retry import RetryPolicy
from pelican_town_specials.providers.safe_download import (
    SafeImageDownloader,
    _resolve_default,
)
from pelican_town_specials.providers.structured_output import (
    StructuredOutputError,
    StructuredOutputValidationFailed,
    validate_structured,
)

Sleep = Callable[[float], Any]
Clock = Callable[[], float]
UuidFactory = Callable[[], UUID]
DnsResolver = Callable[[str], list[str]]
TModel = TypeVar("TModel", bound=BaseModel)

_MAX_IMAGE_BYTES = 20 * 1024 * 1024
MAX_REPAIRS = 2
_CHANNEL_NAMES = {
    ProviderChannel.CHAT: "对话与视觉通道",
    ProviderChannel.IMAGE: "图像生成通道",
}


async def _default_sleep(delay: float) -> None:
    await asyncio.sleep(delay)


class OpenAICompatibleGateway:
    def __init__(
        self,
        *,
        settings: ProviderSettings,
        secret_store: SecretStore,
        http_client: httpx.AsyncClient | None = None,
        sleep: Sleep = _default_sleep,
        clock: Clock = monotonic,
        uuid_factory: UuidFactory = uuid4,
        dns_resolver: DnsResolver | None = None,
    ) -> None:
        self._settings = settings
        self._secret_store = secret_store
        self._clock = clock
        self._uuid = uuid_factory
        self._sleep = sleep
        self._retry = RetryPolicy(max_retries=settings.max_automatic_retries)
        self._http_client = http_client or httpx.AsyncClient()
        self._downloader = SafeImageDownloader(
            http_client=self._http_client,
            resolve_dns=dns_resolver or _resolve_default,
        )

    async def analyze_dish(
        self,
        request: DishAnalysisRequest,
        *,
        json_only: bool = False,
    ) -> DishAnalysis:
        self._require_model(self._settings.vision_model, "vision_model")
        prompt, json_instruction = analysis_prompt_for(request.language)
        if request.context_text:
            prompt += context_text_section(
                request.context_text,
                language=request.language,
            )
        if request.regeneration_instructions:
            prompt = (
                prompt
                + regeneration_instruction_section(
                    request.regeneration_instructions,
                    language=request.language,
                )
            )
        content = await self._chat_structured(
            model=self._settings.vision_model,
            request_id=request.request_id,
            prompt=prompt,
            json_instruction=json_instruction,
            target_type=DishAnalysis,
            image_data_urls=(
                self._data_url(request.image.data, request.image.media_type),
            ),
            json_only=json_only,
            language=request.language,
        )
        return content

    async def design_ask_gus(
        self,
        request: AskGusDesignRequest,
        *,
        json_only: bool = False,
    ) -> GeneratedDishCore:
        self._require_model(self._settings.text_model, "text_model")
        prompt, json_instruction = ask_gus_prompt_for(request.language)
        analysis_prefix = (
            "Dish analysis:" if request.language is Language.EN_US else "菜品分析："
        )
        prompt = (
            f"{prompt}\n\n{analysis_prefix}\n"
            f"{request.analysis.model_dump_json(by_alias=True)}"
        )
        if request.context_text:
            prompt += context_text_section(
                request.context_text,
                language=request.language,
            )
        if request.regeneration_instructions:
            prompt = (
                prompt
                + regeneration_instruction_section(
                    request.regeneration_instructions,
                    language=request.language,
                )
            )
        content = await self._chat_structured(
            model=self._settings.text_model,
            request_id=request.request_id,
            prompt=prompt,
            json_instruction=json_instruction,
            target_type=GeneratedDishCore,
            image_data_urls=None,
            json_only=json_only,
            language=request.language,
        )
        return content

    async def verify_ingredient_candidates(
        self, request: IngredientVerifierRequest
    ) -> IngredientVerifierResponse:
        """Verify one dish in a single text request without repair or retry."""

        self._require_model(self._settings.text_model, "text_model")
        prompt, json_instruction = ingredient_verifier_prompt(request)
        body = self._chat_body(
            model=self._settings.text_model,
            prompt=prompt,
            json_instruction=json_instruction,
            image_data_urls=None,
            use_json_schema=True,
            target_type=IngredientVerifierResponse,
        )
        response = await self._request(
            channel=ProviderChannel.CHAT,
            path="chat/completions",
            request_id=request.request_id,
            max_retries=0,
            json=body,
        )
        if response.status_code >= 400:
            raise self._provider_error(response)
        try:
            content = _extract_chat_text(response)
            result = validate_structured(IngredientVerifierResponse, content)
        except StructuredOutputValidationFailed as exc:
            raise self._invalid_structured_output_error(exc.issues) from exc
        except StructuredOutputError as exc:
            raise self._invalid_structured_output_error([]) from exc
        try:
            return validate_ingredient_verifier_response(request, result)
        except ValueError as exc:
            raise self._invalid_structured_output_error(
                [{"loc": ["items"], "type": "invalid_verifier_selection"}]
            ) from exc

    async def match_canonical(
        self,
        request: CanonicalMatchRequest,
        *,
        json_only: bool = False,
    ) -> CanonicalMatchResponse:
        self._require_model(self._settings.text_model, "text_model")
        prompt, json_instruction = canonical_match_prompt_for(request.language)
        analysis_label = (
            "Current dish analysis:" if request.language is Language.EN_US else "当前菜品分析："
        )
        context_label = "Current contextText:" if request.language is Language.EN_US else "当前 contextText："
        candidates_label = "Supplied candidates:" if request.language is Language.EN_US else "提供的候选："
        payload = {
            "analysis": request.analysis.model_dump(by_alias=True, mode="json"),
            "contextText": request.context_text,
            "language": request.language.value,
            "candidates": [
                candidate.model_dump(by_alias=True, mode="json")
                for candidate in request.candidates
            ],
        }
        prompt = (
            f"{prompt}\n\n{analysis_label}\n"
            f"{json.dumps(payload['analysis'], ensure_ascii=False, separators=(',', ':'))}\n"
            f"{context_label}\n"
            f"{json.dumps(payload['contextText'], ensure_ascii=False)}\n"
            f"{candidates_label}\n"
            f"{json.dumps(payload['candidates'], ensure_ascii=False, separators=(',', ':'))}"
        )
        return await self._chat_structured(
            model=self._settings.text_model,
            request_id=request.request_id,
            prompt=prompt,
            json_instruction=json_instruction,
            target_type=CanonicalMatchResponse,
            image_data_urls=None,
            json_only=json_only,
            language=request.language,
        )

    async def compare_canonical_icon(
        self,
        request: CanonicalIconComparisonRequest,
        *,
        json_only: bool = False,
    ) -> CanonicalIconComparisonResponse:
        """Judge whether the current dish photo matches the recorded canonical
        icon source closely enough to reuse it (M13 Task 58).

        The comparison is a dual-image vision call through the configured
        ``vision_model`` (the same route that analyzes the original photo), so
        personal and trial configurations behave like the rest of the pipeline.
        """
        self._require_model(self._settings.vision_model, "vision_model")
        prompt, json_instruction = icon_similarity_prompt_for(request.language)
        current_label = (
            "Current dish photo:" if request.language is Language.EN_US else "本次菜品照片："
        )
        canonical_label = (
            "Archived dish icon source:" if request.language is Language.EN_US else "已归档菜品图标源图："
        )
        prompt = f"{prompt}\n\n{current_label}\n{canonical_label}"
        return await self._chat_structured(
            model=self._settings.vision_model,
            request_id=request.request_id,
            prompt=prompt,
            json_instruction=json_instruction,
            target_type=CanonicalIconComparisonResponse,
            image_data_urls=(
                self._data_url(
                    request.current_original.data, request.current_original.media_type
                ),
                self._data_url(
                    request.canonical_icon_source.data,
                    request.canonical_icon_source.media_type,
                ),
            ),
            json_only=json_only,
            language=request.language,
        )

    async def generate_image(self, request: ImageGenerationRequest) -> GeneratedImage:
        model = self._settings.image_model
        self._require_model(model, "image_model")
        if request.operation is ImageOperation.EDIT:
            return await self._generate_edit(request, model=model)
        return await self._generate_generation(request, model=model)

    async def _chat_structured(
        self,
        *,
        model: str,
        request_id: UUID,
        prompt: str,
        json_instruction: str,
        target_type: type[TModel],
        image_data_urls: tuple[str, ...] | None,
        json_only: bool = False,
        language: Language = Language.ZH_CN,
    ) -> TModel:
        use_json_schema = not json_only
        repairs = 0
        current_prompt = prompt
        while True:
            body = self._chat_body(
                model=model,
                prompt=current_prompt,
                json_instruction=json_instruction,
                image_data_urls=image_data_urls,
                use_json_schema=use_json_schema,
                target_type=target_type,
            )
            response = await self._request(
                channel=ProviderChannel.CHAT,
                path="chat/completions",
                request_id=request_id,
                json=body,
            )
            if response.status_code == 400 and use_json_schema and _is_format_capability_error(
                response.text
            ):
                use_json_schema = False
                continue
            if response.status_code >= 400:
                raise self._provider_error(response)

            try:
                content = _extract_chat_text(response)
                return validate_structured(target_type, content)
            except StructuredOutputValidationFailed as exc:
                if repairs >= MAX_REPAIRS:
                    raise self._invalid_structured_output_error(exc.issues) from exc
                repairs += 1
                current_prompt = _repair_prompt(
                    prompt, json_instruction, exc.issues, language=language
                )
            except StructuredOutputError as exc:
                if repairs >= MAX_REPAIRS:
                    raise self._invalid_structured_output_error([]) from exc
                repairs += 1
                current_prompt = _repair_prompt_plain(
                    prompt, json_instruction, language=language
                )

    async def _generate_edit(
        self,
        request: ImageGenerationRequest,
        *,
        model: str,
    ) -> GeneratedImage:
        files: list[tuple[str, tuple[str, bytes, str]]] = []
        image_field = "image" if len(request.source_images) == 1 else "image[]"
        for index, image in enumerate(request.source_images):
            files.append(
                (image_field, (f"image-{index}", image.data, image.media_type.value))
            )
        data: dict[str, str] = {"model": model, "prompt": request.prompt, "n": "1"}
        if request.size:
            data["size"] = request.size
        if request.quality:
            data["quality"] = request.quality
        response = await self._request(
            channel=ProviderChannel.IMAGE,
            path="images/edits",
            request_id=request.request_id,
            data=data,
            files=files,
        )
        return await self._parse_image_response(response, request)

    async def _generate_generation(
        self,
        request: ImageGenerationRequest,
        *,
        model: str,
    ) -> GeneratedImage:
        body: dict[str, object] = {
            "model": model,
            "prompt": request.prompt,
            "n": 1,
        }
        if request.size:
            body["size"] = request.size
        if request.quality:
            body["quality"] = request.quality
        response = await self._request(
            channel=ProviderChannel.IMAGE,
            path="images/generations",
            request_id=request.request_id,
            json=body,
        )
        return await self._parse_image_response(response, request)

    async def _parse_image_response(
        self,
        response: httpx.Response,
        request: ImageGenerationRequest,
    ) -> GeneratedImage:
        if response.status_code >= 400:
            raise self._provider_error(response)
        try:
            payload = response.json()
        except (ValueError, json.JSONDecodeError) as exc:
            raise self._provider_image_error("provider returned invalid JSON") from exc
        data = payload.get("data")
        if not isinstance(data, list) or not data:
            raise self._provider_image_error("provider returned no image data")
        item = data[0]
        if not isinstance(item, dict):
            raise self._provider_image_error("provider image item is malformed")
        revised_prompt = item.get("revised_prompt")
        b64 = item.get("b64_json")
        if isinstance(b64, str):
            raw = _decode_b64(b64)
            media = _detect_strict_media(raw)
            return GeneratedImage(data=raw, media_type=media, revised_prompt=revised_prompt)
        image_url = item.get("url")
        if isinstance(image_url, str):
            downloaded = await self._downloader.download(image_url)
            return GeneratedImage(
                data=downloaded.data,
                media_type=downloaded.media_type,
                revised_prompt=revised_prompt,
            )
        raise self._provider_image_error("provider image has no usable content")

    def _chat_body(
        self,
        *,
        model: str,
        prompt: str,
        json_instruction: str,
        image_data_urls: tuple[str, ...] | None,
        use_json_schema: bool,
        target_type: type[TModel],
    ) -> dict[str, object]:
        content: list[dict[str, object]] = [
            {"type": "text", "text": f"{prompt}\n{json_instruction}"}
        ]
        for image_data_url in image_data_urls or ():
            content.append(
                {"type": "image_url", "image_url": {"url": image_data_url}}
            )
        body: dict[str, object] = {
            "model": model,
            "messages": [{"role": "user", "content": content}],
        }
        if use_json_schema:
            body["response_format"] = {
                "type": "json_schema",
                "json_schema": _model_schema(target_type.__name__.lower(), target_type),
            }
        return body

    @staticmethod
    def _require_model(model: str, field: str) -> None:
        """Fail locally when a required model is empty instead of a cryptic relay error."""
        if not model or not model.strip():
            channel = ProviderChannel.IMAGE if field == "image_model" else ProviderChannel.CHAT
            raise AppError(
                code="PTS_PROVIDER_NOT_CONFIGURED",
                message=f"{_CHANNEL_NAMES[channel]}的模型未配置，请在设置页填写模型 ID。",
                http_status=422,
                details={"channel": channel.value.lower(), "emptyFields": [field]},
                retryable=False,
            )

    def _data_url(self, data: bytes, media_type: ImageMediaType) -> str:
        return f"data:{media_type.value};base64,{base64.b64encode(data).decode('ascii')}"

    async def _request(
        self,
        *,
        channel: ProviderChannel,
        path: str,
        request_id: UUID,
        max_retries: int | None = None,
        **kwargs: Any,
    ) -> httpx.Response:
        if channel is ProviderChannel.CHAT:
            base_url = self._settings.chat_base_url
            timeout = self._settings.chat_timeout_seconds
        else:
            base_url = self._settings.image_base_url
            timeout = self._settings.image_timeout_seconds
        url = f"{base_url.rstrip('/')}/{path}"
        secret = self._secret_store.get_channel_api_key(channel)
        key = secret.get_secret_value() if secret is not None else ""
        if not key.strip():
            raise self._auth_error(channel, "的 API Key 未配置。")
        headers = dict(kwargs.pop("headers", {}))
        headers["X-Request-ID"] = str(request_id)
        headers["Authorization"] = f"Bearer {key}"
        retry = (
            self._retry
            if max_retries is None
            else RetryPolicy(max_retries=max_retries)
        )
        attempt = 0
        while True:
            try:
                response = await self._http_client.request(
                    "POST", url, headers=headers, timeout=timeout, **kwargs
                )
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                if retry.should_retry(attempt=attempt, retryable=True):
                    await self._sleep(retry.delay_for(attempt))
                    attempt += 1
                    continue
                raise self._unavailable_error(
                    "Provider 请求超时或网络不可用。"
                ) from exc

            if response.status_code in (401, 403):
                raise self._auth_error(channel, "的 API Key 无效或未授权。")
            if (
                response.status_code == 408
                or response.status_code == 429
                or 500 <= response.status_code <= 599
            ):
                if retry.should_retry(attempt=attempt, retryable=True):
                    await self._sleep(retry.delay_for(attempt))
                    attempt += 1
                    continue
                if response.status_code == 429:
                    raise self._rate_limited_error()
                raise self._unavailable_error("Provider 服务暂时不可用。")
            return response

    def _provider_error(self, response: httpx.Response) -> AppError:
        details: dict[str, object] = {"providerHttpStatus": response.status_code}
        provider_message = _extract_provider_message(response)
        if provider_message is not None:
            details["providerError"] = provider_message
        return AppError(
            code="PTS_PROVIDER_REQUEST_FAILED",
            message="Provider 返回了无法处理的响应。",
            http_status=502,
            details=details,
            retryable=True,
        )

    def _provider_image_error(self, message: str) -> AppError:
        return AppError(
            code="PTS_PROVIDER_IMAGE_INVALID",
            message=message,
            http_status=502,
            details={},
            retryable=False,
        )

    def _invalid_structured_output_error(self, issues: list[dict[str, object]]) -> AppError:
        redacted = [
            _summarize_single_issue(issue) for issue in issues
        ]
        return AppError(
            code="PTS_PROVIDER_INVALID_STRUCTURED_OUTPUT",
            message="Provider 结构化输出无法通过校验。",
            http_status=502,
            details={"issues": redacted},
            retryable=False,
        )

    def _auth_error(self, channel: ProviderChannel, reason: str) -> AppError:
        return AppError(
            code="PTS_PROVIDER_AUTH_FAILED",
            message=f"{_CHANNEL_NAMES[channel]}{reason}",
            http_status=502,
            details={"channel": channel.value.lower()},
            retryable=False,
        )

    def _rate_limited_error(self) -> AppError:
        return AppError(
            code="PTS_PROVIDER_RATE_LIMITED",
            message="Provider 请求被限流，请稍后重试。",
            http_status=502,
            details={},
            retryable=True,
        )

    def _unavailable_error(self, message: str) -> AppError:
        return AppError(
            code="PTS_PROVIDER_UNAVAILABLE",
            message=message,
            http_status=502,
            details={},
            retryable=True,
        )


def _model_schema[TModel: BaseModel](
    name: str, model: type[TModel]
) -> dict[str, object]:
    schema = cast(Any, model).model_json_schema(by_alias=True)
    _strip_frozen_fields(schema, _frozen_fields_by_model(model))
    _strictify_schema(schema)
    return {"name": name, "strict": True, "schema": schema}


def _frozen_fields_by_model(model: type[BaseModel]) -> dict[str, set[str]]:
    """Map model class names to their read-only (derived) field aliases.

    Derived fields are computed by domain ``model_validator``s, so the provider
    schema must not require the model to produce them (``_strictify_schema``
    would otherwise mark them ``required`` and the domain ``before`` validator
    would reject the echoed values). A model-level ``ConfigDict(frozen=True)``
    does not propagate to ``FieldInfo.frozen``, so only fields explicitly
    declared ``Field(..., frozen=True)`` are collected here.
    """
    collected: dict[str, type[BaseModel]] = {}
    _collect_models(model, collected)
    return {
        name: {
            field.alias or field_name
            for field_name, field in cls.model_fields.items()
            if field.frozen
        }
        for name, cls in collected.items()
    }


def _collect_models(
    model: type[BaseModel], collected: dict[str, type[BaseModel]]
) -> None:
    if model.__name__ in collected:
        return
    collected[model.__name__] = model
    for field in model.model_fields.values():
        _collect_annotation(field.annotation, collected)


def _collect_annotation(
    annotation: object, collected: dict[str, type[BaseModel]]
) -> None:
    origin = get_origin(annotation)
    if origin is Annotated:
        args = get_args(annotation)
        if args:
            _collect_annotation(args[0], collected)
        return
    if origin is not None:
        for arg in get_args(annotation):
            _collect_annotation(arg, collected)
        return
    if isinstance(annotation, type) and issubclass(annotation, BaseModel):
        _collect_models(annotation, collected)


def _strip_frozen_fields(
    node: object, frozen_by_model: dict[str, set[str]]
) -> None:
    """Recursively remove ``Field(frozen=True)`` properties from a JSON schema.

    Walks every object schema (top level and ``$defs``) and, when the node's
    ``title`` matches a collected model name, drops that model's read-only
    properties. ``required`` is pruned in the same pass; ``_strictify_schema``
    later rebuilds it from the surviving properties.
    """
    if isinstance(node, dict):
        title = node.get("title")
        if isinstance(title, str):
            frozen = frozen_by_model.get(title)
            if frozen:
                properties = node.get("properties")
                if isinstance(properties, dict):
                    for alias in frozen:
                        properties.pop(alias, None)
                required = node.get("required")
                if isinstance(required, list):
                    node["required"] = [
                        item for item in required if item not in frozen
                    ]
        for value in node.values():
            _strip_frozen_fields(value, frozen_by_model)
    elif isinstance(node, list):
        for item in node:
            _strip_frozen_fields(item, frozen_by_model)


def _strictify_schema(node: object) -> None:
    """Make every object schema's `required` include all properties.

    The provider's strict response_format requires `required` to cover every
    key in `properties` (optional fields included). This transforms the
    standard pydantic schema accordingly, in place.
    """
    if not isinstance(node, dict):
        return
    properties = node.get("properties")
    if isinstance(properties, dict):
        node["required"] = sorted(properties)
    for value in node.values():
        if isinstance(value, dict):
            _strictify_schema(value)
        elif isinstance(value, list):
            for item in value:
                _strictify_schema(item)


def _extract_provider_message(response: httpx.Response) -> str | None:
    """Extract a redacted provider error message for diagnostics.

    Reads ``error.message`` from a JSON response body, collapses whitespace,
    and truncates to 200 characters. Returns ``None`` when the body cannot be
    parsed as JSON, has no dict ``error``, or the message is not a non-empty
    string. The request body, images, and credentials are never echoed.
    """
    try:
        payload = response.json()
    except (ValueError, json.JSONDecodeError):
        return None
    if not isinstance(payload, dict):
        return None
    error = payload.get("error")
    if not isinstance(error, dict):
        return None
    message = error.get("message")
    if not isinstance(message, str):
        return None
    try:
        authorization = response.request.headers.get("Authorization", "")
    except RuntimeError:
        authorization = ""
    key = authorization.removeprefix("Bearer ")
    collapsed = " ".join(redact_text(message, sensitive_values=(key,)).split())
    if not collapsed:
        return None
    if len(collapsed) > 200:
        collapsed = collapsed[:199] + "…"
    return collapsed


def _extract_chat_text(response: httpx.Response) -> str:
    try:
        payload = response.json()
    except (ValueError, json.JSONDecodeError) as exc:
        raise StructuredOutputError("provider returned invalid JSON") from exc
    if not isinstance(payload, dict):
        raise StructuredOutputError("provider response JSON is not an object")
    choices = payload.get("choices")
    if not isinstance(choices, list) or not choices:
        raise StructuredOutputError("provider returned no choices")
    message = choices[0].get("message") if isinstance(choices[0], dict) else None
    content = message.get("content") if isinstance(message, dict) else None
    if not isinstance(content, str):
        raise StructuredOutputError("provider message has no text content")
    return content


def _is_format_capability_error(body: str) -> bool:
    lowered = body.lower()
    return "response_format" in lowered or "json_schema" in lowered


def _repair_prompt(
    prompt: str,
    json_instruction: str,
    issues: list[dict[str, object]],
    *,
    language: Language = Language.ZH_CN,
) -> str:
    summary = _summarize_issues(issues)
    if language is Language.EN_US:
        return (
            f"{prompt}\n{json_instruction}\n\nThe previous output failed validation. "
            f"Fix it and return only the corrected JSON object. "
            f"Validation issues: {summary}"
        )
    return (
        f"{prompt}\n{json_instruction}\n\n上次输出未通过校验，请修复。"
        f"只返回修正后的 JSON 对象。校验问题：{summary}"
    )


def _repair_prompt_plain(
    prompt: str,
    json_instruction: str,
    *,
    language: Language = Language.ZH_CN,
) -> str:
    if language is Language.EN_US:
        return (
            f"{prompt}\n{json_instruction}\n\nThe previous output was not a valid pure "
            "JSON object. Return only a JSON object."
        )
    return (
        f"{prompt}\n{json_instruction}\n\n上次输出不是合法的纯 JSON 对象，"
        "请只返回一个 JSON 对象。"
    )


def _summarize_single_issue(issue: dict[str, object]) -> str:
    loc_value = issue.get("loc", [])
    loc = (
        ".".join(str(part) for part in loc_value)
        if isinstance(loc_value, list)
        else "root"
    )
    return f"{loc}:{issue.get('type', '')}"


def _summarize_issues(issues: list[dict[str, object]]) -> str:
    return " ".join(_summarize_single_issue(issue) for issue in issues)


def _decode_b64(value: str) -> bytes:
    try:
        raw = base64.b64decode(value, validate=True)
    except (ValueError, TypeError) as exc:
        raise ValueError("invalid base64 image payload") from exc
    if not raw or len(raw) > _MAX_IMAGE_BYTES:
        raise ValueError("image payload exceeds size limit")
    return raw


def _detect_strict_media(data: bytes) -> ImageMediaType:
    media = _detect_media_type(data)
    if media is None:
        raise ValueError("image payload has unknown media type")
    return media


def _detect_media_type(data: bytes) -> ImageMediaType | None:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ImageMediaType.PNG
    if data.startswith(b"\xff\xd8\xff"):
        return ImageMediaType.JPEG
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return ImageMediaType.WEBP
    return None


def _redact_summary(response: httpx.Response) -> dict[str, object]:
    return {
        "status": response.status_code,
        "requestId": hashlib.sha256(
            (response.headers.get("request-id", "") or "").encode()
        ).hexdigest()[:16],
    }
