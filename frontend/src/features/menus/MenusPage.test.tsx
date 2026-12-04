import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { catalogs, LOCALE_STORAGE_KEY } from "../../i18n/copy";
import { LocaleProvider } from "../../i18n/locale";
import { MenusPage } from "./MenusPage";

const copy = catalogs["zh-CN"];
const server = setupServer();

let menus = [
  {
    menuId: "11111111-1111-4111-8111-111111111111",
    menuSlug: "spring-tea",
    title: "春日茶点",
    subtitle: "午后小憩",
    templateId: "kutea-scroll",
    layoutPreset: "FOUR_GRID",
    itemCount: 3,
    origin: "IMPORTED",
    icon16AssetIds: ["i-1"],
    updatedAt: "2026-12-04T00:00:00Z",
  },
];

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  menus = menus.slice(0, 1);
  server.use(
    http.get("/api/v1/menus", () => HttpResponse.json({ items: menus })),
    http.get("/api/v1/menu-templates", () =>
      HttpResponse.json({
        canvasWidth: 1200,
        canvasHeight: 1600,
        defaultTemplateId: "kutea-scroll",
        templates: [
          {
            templateId: "kutea-scroll",
            labelZh: "苦茶竹简茶卷",
            labelEn: "KuTea Bamboo Scroll",
            primaryTextColor: "#2C221A",
            secondaryTextColor: "#614B36",
            cardBackgroundColor: "#FFFBEF",
            headerSafeRect: { x: 1, y: 1, width: 1, height: 1 },
            bodySafeRect: { x: 1, y: 1, width: 1, height: 1 },
            paperUrl: "/p",
            thumbUrl: "/t",
          },
        ],
      }),
    ),
  );
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function LocationProbe() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LocaleProvider>
        <MemoryRouter initialEntries={["/menus"]}>
          <Routes>
            <Route path="/menus" element={<MenusPage />} />
            <Route path="*" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

function upload() {
  const input = screen.getByLabelText(copy.menuImportPackage, { selector: "input" });
  fireEvent.change(input, { target: { files: [new File(["zip"], "friend.ptsmenu")] } });
}

describe("MenusPage", () => {
  it("lists menus with their paper, size and imported badge", async () => {
    renderPage();
    const card = (await screen.findByText("春日茶点")).closest("li") as HTMLElement;
    expect(within(card).getByText("3 道菜 · 苦茶竹简茶卷")).toBeInTheDocument();
    expect(within(card).getByText(copy.menuOriginImported)).toBeInTheDocument();
  });

  it("creates a blank menu and opens it", async () => {
    server.use(
      http.post("/api/v1/menus", () => HttpResponse.json({ menuId: "new-menu" }, { status: 201 })),
    );
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuCreateBlank }));
    expect(await screen.findByTestId("location")).toHaveTextContent("/menus/new-menu");
  });

  it("imports a shared package and opens the copy", async () => {
    let uploaded = false;
    server.use(
      http.post("/api/v1/menus/import-package", async ({ request }) => {
        uploaded = (request.headers.get("content-type") ?? "").startsWith("multipart/form-data");
        return HttpResponse.json({ menuId: "imported-menu" }, { status: 201 });
      }),
    );
    renderPage();
    await screen.findByText("春日茶点");
    upload();
    expect(await screen.findByTestId("location")).toHaveTextContent("/menus/imported-menu");
    expect(uploaded).toBe(true);
  });

  it.each([
    ["PTS_MENU_PACKAGE_UNSAFE_PATH", "menuImportUnsafe"],
    ["PTS_MENU_PACKAGE_CHECKSUM_MISMATCH", "menuImportTampered"],
    ["PTS_MENU_PACKAGE_GAMEPLAY_INVALID", "menuImportGameplay"],
    ["PTS_MENU_PACKAGE_INVALID", "menuImportFailed"],
  ] as const)("explains a rejected package (%s)", async (code, key) => {
    server.use(
      http.post("/api/v1/menus/import-package", () =>
        HttpResponse.json({ error: { code } }, { status: 422 }),
      ),
    );
    renderPage();
    await screen.findByText("春日茶点");
    upload();
    expect(await screen.findByRole("alert")).toHaveTextContent(copy[key]);
  });

  it("deletes a menu after confirmation", async () => {
    let deleted = false;
    server.use(
      http.delete("/api/v1/menus/:menuId", () => {
        deleted = true;
        menus = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuDelete.replace("{title}", "春日茶点") }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: copy.menuDeleteShort }));
    await waitFor(() => expect(deleted).toBe(true));
    expect(await screen.findByText(copy.menuListEmpty)).toBeInTheDocument();
  });
});
