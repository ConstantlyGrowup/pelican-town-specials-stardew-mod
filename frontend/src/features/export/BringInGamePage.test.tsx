import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { catalogs } from "../../i18n/copy";
import { BringInGamePage } from "./BringInGamePage";

const copy = catalogs["zh-CN"];

const empty = {
  detected: false, source: "NONE", gameDir: null, modsDir: null, gameExeFound: false,
  smapiInstalled: false, contentPatcherInstalled: false, contentPatcherVersion: null,
  contentPatcherOutdated: false,
};
const farm = {
  ...empty, detected: true, source: "SAVED", gameDir: "D:/Farm", modsDir: "D:/Farm/Mods", gameExeFound: true,
};
const server = setupServer(
  http.get("/api/v1/stardew/environment", () => HttpResponse.json(empty)),
  http.get("/api/v1/exports/:export_id", () => HttpResponse.json(record)),
  http.get("/api/v1/exports/:export_id/install-status", () => HttpResponse.json({ installed: false })),
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
  delete (window as Window & { pywebview?: unknown }).pywebview;
});
afterAll(() => server.close());

const record = {
  exportId: "export-1",
  spec: {
    dishIds: ["dish-1"],
    packDisplayName: "家庭菜单",
    packSlug: "FamilyMenu",
    version: "1.0.0",
    description: "一份装满鹈鹕镇风味的菜单。",
    language: "zh-CN",
  },
  authorName: "D20260801",
  uniqueId: "D20260801.PelicanTownSpecials.FamilyMenu",
  status: "SUCCEEDED",
  dishContentHashes: { "dish-1": "a".repeat(64) },
  compilerVersion: "task16-export-compiler-v1",
  gameVersion: "1.6.15",
  contentPatcherFormat: "2.9.0",
  validation: {
    valid: true,
    issues: [],
    validatedAt: "2026-08-04T00:00:00Z",
    validatorVersion: "task16-export-validator-v1",
  },
  artifactAssetId: "00000000-0000-4000-8000-000000000004",
  createdAt: "2026-08-04T00:00:00Z",
  finishedAt: "2026-08-04T00:00:01Z",
  error: null,
};

/** The button waits until the menu has been compared with the Mods folder. */
async function clickInstall() {
  const button = await screen.findByRole("button", { name: /一键装进星露谷 Mods/ });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

function renderInRouter() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/bring-in-game/export-1"]}>
        <Routes>
          <Route path="/bring-in-game/:exportId" element={<BringInGamePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("bring it in-game", () => {
  it("keeps the ZIP, shows three missing lights and links straight to chapter six", async () => {
    server.use(
      http.get("/api/v1/exports/:export_id", () => HttpResponse.json(record)),
    );
    renderInRouter();

    expect(await screen.findByText("家庭菜单")).toBeVisible();
    expect(screen.getByText(/版本: 1\.0\.0/)).toBeVisible();
    expect(await screen.findByText("星露谷本体")).toBeVisible();
    expect(screen.getByText("SMAPI 框架")).toBeVisible();
    expect(screen.getByText("Content Patcher")).toBeVisible();
    expect(screen.getAllByText("未检测到")).toHaveLength(2);
    expect(screen.getByRole("button", { name: /一键装进星露谷 Mods/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "浏览文件夹" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /查看像素图文安装手册/ }));
    expect(screen.getByRole("heading", { name: "准备游戏前置" })).toBeVisible();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("button", { name: copy.downloadZip })).toBeVisible();
  });

  it("calls open-folder endpoint", async () => {
    const openFolderSpy = vi.fn(() => new HttpResponse(null, { status: 204 }));
    server.use(
      http.get("/api/v1/exports/:export_id", () => HttpResponse.json(record)),
      http.post("/api/v1/exports/:export_id/open-folder", openFolderSpy),
    );
    renderInRouter();

    await screen.findByRole("button", { name: copy.openExportFolder });
    fireEvent.click(screen.getByRole("button", { name: copy.openExportFolder }));

    await waitFor(() => expect(openFolderSpy).toHaveBeenCalledTimes(1));
  });
});


it("uploads a dropped shortcut, installs, updates and opens the Mods folder", async () => {
  const opened = vi.fn(() => new HttpResponse(null, { status: 204 }));
  const append = vi.spyOn(FormData.prototype, "append");
  let uploaded: string | null = null;
  let installs = 0;
  server.use(
    http.post("/api/v1/stardew/resolve-shortcut", ({ request }) => {
      uploaded = request.headers.get("content-type");
      return HttpResponse.json(farm);
    }),
    http.post("/api/v1/exports/export-1/install-to-mods", () => HttpResponse.json({
      installedPath: "D:/Farm/Mods/[CP] Menu", packFolderName: "[CP] Menu",
      replacedExisting: installs++ > 0, environment: farm,
    })),
    http.post("/api/v1/stardew/open-mods-folder", opened),
  );
  renderInRouter();
  const drop = await screen.findByRole("button", { name: /拖入桌面星露谷快捷方式/ });
  const file = new File(["game"], "Stardew Valley.lnk");
  fireEvent.drop(drop, { dataTransfer: { files: [file] } });
  expect(await screen.findByText(farm.modsDir)).toBeVisible();
  expect(uploaded).toMatch(/^multipart\/form-data/);
  expect(append).toHaveBeenCalledWith("file", file);
  await clickInstall();
  expect(await screen.findByText(/已装入 .*（新装）/)).toBeVisible();
  expect(screen.getByText(/手册第 6 页/)).toBeVisible();
  expect(screen.queryByRole("button", { name: /一键装进星露谷 Mods/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "打开游戏 Mods 文件夹" }));
  await waitFor(() => expect(opened).toHaveBeenCalledOnce());
});

it.each(["desktop", "browser"])("can save a path from the %s and show a version", async (mode) => {
  let submitted: unknown;
  const pick = vi.fn(async () => farm.gameDir);
  if (mode === "desktop") Object.assign(window, { pywebview: { api: { pick_stardew_directory: pick } } });
  server.use(http.put("/api/v1/stardew/install-path", async ({ request }) => {
    submitted = await request.json();
    return HttpResponse.json({ ...farm, smapiInstalled: true, contentPatcherInstalled: true,
      contentPatcherVersion: "2.9.0" });
  }));
  renderInRouter();
  const path = await screen.findByRole("textbox", { name: "游戏目录" });
  if (mode === "desktop") {
    fireEvent.click(screen.getByRole("button", { name: "浏览文件夹" }));
    expect(pick).toHaveBeenCalledOnce();
  } else {
    fireEvent.change(path, { target: { value: farm.gameDir } });
    fireEvent.click(screen.getByRole("button", { name: "确认路径" }));
  }
  expect(await screen.findByText("已安装 v2.9.0")).toBeVisible();
  expect(screen.getByText("已找到")).toBeVisible();
  expect(screen.queryByRole("link", { name: /下载 SMAPI/ })).toBeNull();
  expect(submitted).toEqual({ path: farm.gameDir });
  fireEvent.click(screen.getByRole("button", { name: "更换目录" }));
  expect(screen.getByRole("textbox", { name: "游戏目录" })).toBeVisible();
});

it("leaves an existing location intact after invalid input and explains a collision", async () => {
  server.use(
    http.get("/api/v1/stardew/environment", () => HttpResponse.json(farm)),
    http.put("/api/v1/stardew/install-path", () => HttpResponse.json({
      error: { code: "PTS_STARDEW_DIR_INVALID" },
    }, { status: 422 })),
    http.post("/api/v1/exports/export-1/install-to-mods", () => HttpResponse.json({
      error: { code: "PTS_STARDEW_PACK_CONFLICT" },
    }, { status: 409 })),
  );
  renderInRouter();
  fireEvent.click(await screen.findByRole("button", { name: "更换目录" }));
  fireEvent.change(screen.getByRole("textbox", { name: "游戏目录" }), { target: { value: "bad" } });
  fireEvent.click(screen.getByRole("button", { name: "确认路径" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Mods 文件夹");
  expect(screen.getByText(farm.modsDir)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  await clickInstall();
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("其他作者或旧的应用数据"));
});

it("keeps the Content Patcher light yellow when its version is too old", async () => {
  const old = { ...farm, smapiInstalled: true, contentPatcherInstalled: true,
    contentPatcherVersion: "2.0.0", contentPatcherOutdated: true };
  server.use(
    http.get("/api/v1/stardew/environment", () => HttpResponse.json(old)),
    http.post("/api/v1/exports/export-1/install-to-mods", () => HttpResponse.json({
      installedPath: "D:/Farm/Mods/[CP] Menu", packFolderName: "[CP] Menu", replacedExisting: false, environment: old,
    })),
  );
  renderInRouter();
  const status = await screen.findByText("v2.0.0 版本过旧，需 2.9.0 或更新");
  expect(status.closest("li")).toHaveAttribute("data-ready", "false");
  expect(screen.getByRole("link", { name: /下载 Content Patcher/ })).toBeVisible();
  await clickInstall();
  expect(await screen.findByText(/手册第 6 页/)).toBeVisible();
});

it("starts the game through SMAPI whenever the prerequisites are found", async () => {
  const launched = vi.fn(() => new HttpResponse(null, { status: 204 }));
  server.use(
    http.get("/api/v1/stardew/environment", () => HttpResponse.json({ ...farm, smapiInstalled: true })),
    http.post("/api/v1/stardew/launch-game", launched),
  );
  renderInRouter();
  const start = await screen.findByRole("button", { name: /用 SMAPI 启动游戏/ });
  expect(screen.getByText(/Content Patcher 还没就绪/)).toBeVisible();
  fireEvent.click(start);
  expect(await screen.findByText(/SMAPI 已启动/)).toBeVisible();
  expect(launched).toHaveBeenCalledOnce();
  server.use(http.post("/api/v1/stardew/launch-game", () => HttpResponse.json({
    error: { code: "PTS_STARDEW_GAME_RUNNING", details: {} },
  }, { status: 409 })));
  fireEvent.click(start);
  expect(await screen.findByRole("alert")).toHaveTextContent("游戏已在运行");
  expect(screen.queryByText(/SMAPI 已启动/)).toBeNull();
});

it("says a menu is already in the game instead of installing it again", async () => {
  let inMods = true;
  server.use(
    http.get("/api/v1/stardew/environment", () => HttpResponse.json({
      ...farm, smapiInstalled: true, contentPatcherInstalled: true, contentPatcherVersion: "2.9.1",
    })),
    http.get("/api/v1/exports/:export_id/install-status", () => HttpResponse.json({ installed: inMods })),
  );
  renderInRouter();
  expect(await screen.findByText(/已带进星露谷/)).toBeVisible();
  expect(screen.queryByRole("button", { name: /一键装进星露谷 Mods/ })).toBeNull();
  expect(screen.getByRole("button", { name: /启动游戏/ })).toHaveClass("btn-primary");
  expect(screen.getByRole("button", { name: "打开游戏 Mods 文件夹" })).toBeVisible();
  // The player removed the mod by hand, so it can be installed again.
  inMods = false;
  fireEvent.click(screen.getByRole("button", { name: "重新检测" }));
  await waitFor(() => expect(screen.getByRole("button", { name: /一键装进星露谷 Mods/ })).toBeEnabled());
  expect(screen.queryByText(/已带进星露谷/)).toBeNull();
});

it("still offers the installation when the installed copy cannot be checked", async () => {
  server.use(
    http.get("/api/v1/stardew/environment", () => HttpResponse.json(farm)),
    http.get("/api/v1/exports/:export_id/install-status", () => new HttpResponse(null, { status: 500 })),
  );
  renderInRouter();
  await waitFor(() => expect(screen.getByRole("button", { name: /一键装进星露谷 Mods/ })).toBeEnabled());
});

it("hides the start button without SMAPI or while choosing another folder", async () => {
  server.use(http.get("/api/v1/stardew/environment", () => HttpResponse.json(farm)));
  renderInRouter();
  await screen.findByText(farm.modsDir);
  expect(screen.queryByRole("button", { name: /启动游戏/ })).toBeNull();
  server.use(http.get("/api/v1/stardew/environment", () => HttpResponse.json({
    ...farm, smapiInstalled: true, contentPatcherInstalled: true, contentPatcherVersion: "2.9.1",
  })));
  fireEvent.click(screen.getByRole("button", { name: "重新检测" }));
  expect(await screen.findByRole("button", { name: /启动游戏/ })).toBeVisible();
  expect(screen.queryByText(/Content Patcher 还没就绪/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "更换目录" }));
  expect(screen.queryByRole("button", { name: /启动游戏/ })).toBeNull();
});

it("names the folder that already holds another copy of the menu", async () => {
  server.use(
    http.get("/api/v1/stardew/environment", () => HttpResponse.json(farm)),
    http.post("/api/v1/exports/export-1/install-to-mods", () => HttpResponse.json({
      error: { code: "PTS_STARDEW_PACK_DUPLICATE", details: { folder: "FamilyMenu\\[CP] Menu" } },
    }, { status: 409 })),
  );
  renderInRouter();
  await screen.findByText(farm.modsDir);
  await clickInstall();
  expect(await screen.findByRole("alert")).toHaveTextContent("FamilyMenu\\[CP] Menu");
});
