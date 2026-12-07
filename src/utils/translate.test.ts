import { describe, expect, it } from "vitest";
import { en } from "@/locales/en";
import { ptBR } from "@/locales/ptBR";
import { createTranslator, interpolate, translate } from "./translate";

describe("interpolate", () => {
  it("replaces named placeholders", () => {
    expect(interpolate("{count} linhas de {table}", { count: 3, table: "users" })).toBe(
      "3 linhas de users",
    );
  });

  it("keeps placeholders without a value", () => {
    expect(interpolate("Fechar {title}")).toBe("Fechar {title}");
  });
});

describe("translate", () => {
  it("reads the message for the chosen locale", () => {
    expect(translate("pt-BR", "common.cancel")).toBe("Cancelar");
    expect(translate("en", "common.cancel")).toBe("Cancel");
  });

  it("fills parameters through a translator", () => {
    const t = createTranslator("en");

    expect(t("tab.close", { title: "users" })).toBe("Close users");
  });
});

describe("dictionaries", () => {
  it("have the same placeholders in every language", () => {
    const placeholdersOf = (text: string) =>
      [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

    for (const key of Object.keys(ptBR) as (keyof typeof ptBR)[]) {
      expect(placeholdersOf(en[key]), key).toEqual(placeholdersOf(ptBR[key]));
    }
  });
});
