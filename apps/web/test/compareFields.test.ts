import { afterEach, describe, expect, it } from "vitest";
import { setLocale } from "../src/i18n.ts";
import { fieldText } from "../src/CompareSection.tsx";

// Two works compared (backlog 8.24): each difference's field in the language shown, as the Compare section lists it.

afterEach(() => setLocale("en", false));

describe("a difference's field", () => {
  it("is named in the interface's language, an AI or a URI parameter as it is", () => {
    const field = (name: string) => fieldText({ kind: "setting", field: name, a: "", b: "" });
    expect(["Setting size", "Step 2: retail", "Page element 3 (text)", "Symbol picked", "(10)", "?lang"].map(field))
      .toEqual(["Setting size", "Step 2: retail", "Page element 3 (text)", "Symbol picked", "(10)", "?lang"]);
    setLocale("pt-BR", false);
    expect(["Setting size", "Step 2: retail", "Page element 3 (text)", "Symbol picked", "Printer profile", "(10)", "?lang"].map(field))
      .toEqual(["Configuração size", "Passo 2: retail", "Elemento 3 da página (text)", "Símbolo escolhido", "Perfil da impressora", "(10)", "?lang"]);
  });
});
