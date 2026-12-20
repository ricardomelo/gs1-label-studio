import { expect, test, type Page } from "@playwright/test";

// A label printer's file in the Check Studio (backlog 8.20, mock-up A of two): a ZPL file chosen or pasted, each
// barcode field read from its commands as the printer prints it and listed with its verdict; one chosen shows its
// result, its field data and what the printer adds; a field not read says why; the fields checked as one item.

const studio = (page: Page) => page.getByRole("main", { name: "Check Studio" });
const ZPL = [
  "^XA",
  "^FO60,60^BCN,120,Y,N,N,N^FD>;>80109506000134352>610AB12^FS",
  "^FO60,300^BXN,6,200,0,0,6,_^FD_10109506000134353^FS",
  "^FO60,500^B3N,N,100^FDABC^FS",
  "^XZ",
].join("\n");

async function openFile(page: Page) {
  await page.goto("/#/check");
  await studio(page).getByRole("button", { name: "Print file" }).click();
}

test("a pasted ZPL: each barcode read as the printer prints it, with its verdict, one chosen showing its result", async ({ page }) => {
  await openFile(page);
  const panel = studio(page).locator(".print-file");
  await panel.getByRole("textbox", { name: "or paste the ZPL" }).fill(ZPL);
  await expect(panel.getByRole("status")).toHaveText("3 barcodes in 1 label, read from their commands as the printer prints them:");
  const list = panel.getByRole("list", { name: "The barcodes found" });
  await expect(list.getByRole("button")).toHaveText(["1 ^BC GS1-128 · label 1 ✓", "2 ^BX GS1 DataMatrix · label 1 ✕"]);
  await expect(list.locator("li").nth(2)).toHaveText("3 ^B3 Another barcode · label 1 ?");
  await expect(panel).toContainText("Not read: ^B3 in label 1 (60,500). Not a GS1 barcode: not read here.");
  // The first: follows, its field data as written
  const verdict = studio(page).locator(".verdict");
  await expect(verdict).toHaveAttribute("data-verdict", "follows");
  await expect(panel.locator(".print-file-field")).toContainText("^BC at 60,60, field data as written: >;>80109506000134352>610AB12");
  // The second: a wrong check digit
  await list.getByRole("button", { name: /\^BX/ }).click();
  await expect(verdict).toHaveAttribute("data-verdict", "does-not-follow");
  await expect(studio(page).locator(".finding").first()).toHaveAttribute("data-code", "C1");
  await studio(page).getByRole("radio", { name: "Expert" }).click();
  await expect(studio(page).locator(".expert")).toContainText("A label printer's file (ZPL)");
  // The two checked as one item
  await expect(studio(page).getByRole("button", { name: "Check all 2 as one item" })).toBeVisible();
});

test("a ZPL file chosen, in Portuguese, with what the printer adds; nothing found said so", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("gs1-label-studio.locale", "pt-BR"));
  await page.goto("/#/check");
  await page.getByRole("main", { name: "Estúdio de verificação" }).getByRole("button", { name: "Arquivo de impressão" }).click();
  const panel = page.locator(".print-file");
  await expect(panel.getByRole("heading")).toHaveText("Arquivo de uma impressora de etiquetas (ZPL)");
  await panel.locator("input[type=file]").setInputFiles({ name: "label.zpl", mimeType: "text/plain", buffer: Buffer.from("^XA^FO40,50^BEN,120,Y,N^FD950600013435^FS^XZ") });
  await expect(panel.getByRole("status")).toHaveText("1 código de barras em 1 etiqueta, lido dos comandos como a impressora o imprime:");
  await expect(panel.locator(".print-file-field")).toContainText("A impressora acrescenta o dígito verificador.");
  await expect(page.locator(".verdict")).toHaveAttribute("data-verdict", "follows");
  await panel.getByRole("textbox").fill("^XA^FO10,10^A0N,30^FDtext^FS^XZ");
  await expect(panel.getByRole("status")).toHaveText("Nenhum código de barras encontrado: um campo de código de barras em ZPL é um comando ^B com seus dados em ^FD.");
});
