"""Small offline fixtures. Never connects to a database or changes production data."""
import unittest
from unittest.mock import patch
from prepareRetailRefresh import consolidated_row, decode_cell, number, prepare, validate_common


def fixture():
    return {
        "ID": "2", "PERIODO": "24M", "DATA": "24-26", "Código Barras SKU": "12345678901234",
        "Nome SKU": "PRODUTO FIXTURE 750ML", "NACIONAL / IMPORTADO": "NACIONAL",
        "ORIGEM": "BRASIL", "REGIAO": "REGIAO FIXTURE", "DOC": "OUTROS", "CATEGORIA": "VINHO",
        "FINO / MESA / SIDRA": "VINHO FINO", "TIPO": "BRANCO", "UVA": "UVA FIXTURE",
        "TIPO ESPUMANTE": "NAO APLICADO", "Marca SKU": "MARCA FIXTURE", "EMPRESA": "EMPRESA FIXTURE",
        "FORMATO EMBALAGEM": "GARRAFA PADRAO (750ML)", "FORMATO_EMBALAGEM": "GARRAFA PADRAO (750ML)",
        "TAM. EMBALAGEM (ML)": "750", "TAM. GARRAFA (L)": "0.75",
        "GARRAFAS": "10", "LITROS": "7.5", "CX9L": "0.83333333333333",
        "PREÇO": "20", "FATURAMENTO": "200", "SEG PRECO RETAIL": "B",
    }


class PreparationTests(unittest.TestCase):
    def test_decimals_and_encoding(self):
        self.assertEqual(number("1.234,56"), "1234.56")
        self.assertEqual(number("219.94134897360703"), "219.94134897360703")
        self.assertEqual(decode_cell("C\xf3digo"), "Código")
        self.assertEqual(decode_cell("\xc3\x81NGELES"), "ÁNGELES")

    def test_mapping_preserves_codes_provenance_and_new_columns(self):
        raw = fixture()
        mapped = consolidated_row(raw, validate_common(raw))
        self.assertEqual(mapped["CODIGO BARRA"], "12345678901234")
        self.assertEqual(mapped["FONTE"], "SCANTECH")
        self.assertEqual(mapped["NAC / IMP"], "Nacional")
        self.assertEqual(mapped["REGIAO"], raw["REGIAO"])
        self.assertEqual(mapped["GARRAFAS"], "10")
        self.assertNotIn("id", mapped)  # Source ID is not a unique database ID.
        self.assertEqual(mapped["ID FONTE"], "2")

    def test_unknown_metrics_are_not_zero_or_reconstructed(self):
        row = {**fixture(), "GARRAFAS": " -   ", "LITROS": ""}
        numeric = validate_common(row, allow_missing_metrics=True)
        self.assertIsNone(numeric["GARRAFAS"])
        self.assertIsNone(numeric["LITROS"])
        with self.assertRaises(ValueError):
            validate_common(row)

    def test_no_truncated_barcodes_or_empty_description(self):
        for update in ({"Código Barras SKU": "5,60E+12"}, {"Nome SKU": ""}):
            with self.assertRaises(ValueError):
                validate_common({**fixture(), **update})

    def test_monthly_unit_error_and_duplicate_are_rejected(self):
        raw = fixture()
        for updates, error in [
            ({"LITROS": "13.333333"}, "monthly_litres_mismatch"),
            ({}, "duplicate_monthly_identity"),
        ]:
            monthly = {**raw, **updates, "ANO": "2026", "MÊS": "SETEMBRO", "DATA": "202609"}
            with patch("prepareRetailRefresh.csv_rows", return_value=iter([raw])), \
                 patch("prepareRetailRefresh.xlsx_rows", return_value=iter([monthly, monthly])):
                with self.assertRaisesRegex(ValueError, error):
                    prepare("fixture.csv", "fixture.xlsx")


if __name__ == "__main__":
    unittest.main()
