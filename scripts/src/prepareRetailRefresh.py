"""Validate the authorized Retail files and stage canonical data; never connects to a DB."""
import argparse
import collections
import csv
import hashlib
import json
from decimal import Decimal, InvalidOperation
from pathlib import Path
import re
import xml.etree.ElementTree as ET
import zipfile

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
MONTHS = {"SETEMBRO": "202609", "OUTUBRO": "202610"}


def number(value):
    text = str(value).strip()
    if "," in text:
        text = text.replace(".", "").replace(",", ".")
    try:
        result = Decimal(text)
    except InvalidOperation:
        raise ValueError("invalid_numeric") from None
    if not result.is_finite():
        raise ValueError("invalid_numeric")
    return format(result, "f")


def decode_cell(value):
    # The CSV contains Windows-1252 fields and some UTF-8 encoded fields.
    # Decode actual bytes, never guess a product name or replace invalid bytes.
    raw = value.encode("latin1")
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("cp1252")


def csv_rows(path):
    with open(path, encoding="latin1", newline="") as file:
        for row in csv.DictReader(file, delimiter=";"):
            if None in row or any(value is None for value in row.values()):
                raise ValueError("csv_shape")
            yield {decode_cell(key): decode_cell(value) for key, value in row.items()}


def xlsx_rows(path):
    with zipfile.ZipFile(path) as archive:
        strings = ["".join(item.itertext()) for item in ET.fromstring(
            archive.read("xl/sharedStrings.xml")).findall("m:si", NS)]
        headers = None
        for _, row in ET.iterparse(archive.open("xl/worksheets/sheet1.xml"), events=("end",)):
            if row.tag != "{" + NS["m"] + "}row":
                continue
            cells = {}
            for cell in row:
                value = cell.find("m:v", NS)
                value = value.text if value is not None and value.text is not None else ""
                if cell.get("t") == "s":
                    value = strings[int(value)] if value else ""
                elif cell.get("t") == "inlineStr":
                    value = "".join(cell.find("m:is", NS).itertext())
                cells[re.sub(r"\d", "", cell.get("r"))] = value
            if headers is None:
                headers = cells
            else:
                result = {name: cells.get(column, "") for column, name in headers.items()}
                if any(result.values()):
                    yield result
            row.clear()


def validate_common(row, allow_missing_metrics=False):
    code = row["Código Barras SKU"].strip()
    # Preserve the complete identifier; this is NOT unit/GS1 certification.
    if not re.fullmatch(r"\d{8,14}", code):
        raise ValueError("barcode_truncated_or_non_numeric")
    if not row["Nome SKU"].strip():
        raise ValueError("missing_description")
    numeric = {}
    for key in ("TAM. EMBALAGEM (ML)", "TAM. GARRAFA (L)", "GARRAFAS",
                "LITROS", "CX9L", "PREÇO", "FATURAMENTO"):
        if allow_missing_metrics and key in ("GARRAFAS", "LITROS", "CX9L", "FATURAMENTO") \
                and row[key].strip() in ("", "-"):
            numeric[key] = None
        else:
            numeric[key] = number(row[key])
    if not allow_missing_metrics and any(Decimal(value) < 0 for value in numeric.values() if value is not None):
        raise ValueError("negative_metric")
    if Decimal(numeric["TAM. EMBALAGEM (ML)"]) <= 0:
        raise ValueError("invalid_packaging")
    return numeric


def consolidated_row(row, numeric):
    size = Decimal(numeric["TAM. GARRAFA (L)"])
    price = Decimal(numeric["PREÇO"])
    origin = row["NACIONAL / IMPORTADO"]
    return {
        "ID FONTE": row["ID"], "PERIODO": row["PERIODO"], "DATA": row["DATA"],
        "CODIGO BARRA": row["Código Barras SKU"].strip(),
        "DESCRICAO COMPLETA": row["Nome SKU"], "MARCA": row["Marca SKU"],
        "FABRICANTE": row["EMPRESA"], "CATEGORIA": row["CATEGORIA"], "TIPO": row["TIPO"],
        "NAC / IMP": {"NACIONAL": "Nacional", "IMPORTADO": "Importado"}.get(origin, origin),
        "PAIS DE ORIGEM": row["ORIGEM"], "FINO / MESA": row["FINO / MESA / SIDRA"],
        "REGIAO": row["REGIAO"], "DOC": row["DOC"], "UVA": row["UVA"],
        "TIPO ESPUMANTE": row["TIPO ESPUMANTE"],
        "FORMATO EMBALAGEM": row["FORMATO EMBALAGEM"],
        "TAM. EMBALAGEM": numeric["TAM. EMBALAGEM (ML)"],
        "TAM. GARRAFA": numeric["TAM. GARRAFA (L)"],
        "PRECO RETAIL": numeric["PREÇO"],
        # Existing read-model field explicitly denotes this derived unit price.
        "PRECO POR LITRO": format(price / size, "f") if size > 0 else None,
        "GARRAFAS": numeric["GARRAFAS"], "LITROS TOTAIS": numeric["LITROS"],
        "CX9L": numeric["CX9L"], "FATURAMENTO TOTAL": numeric["FATURAMENTO"],
        "SEG PRECO RETAIL": row["SEG PRECO RETAIL"], "FONTE": "SCANTECH",
    }


def prepare(consolidated, monthly):
    output = {"consolidated": [], "monthly": []}
    warnings = collections.Counter()
    for row in csv_rows(consolidated):
        numeric = validate_common(row, allow_missing_metrics=True)
        if any(Decimal(value) < 0 for value in numeric.values() if value is not None):
            warnings["consolidated_negative_metrics_preserved"] += 1
        if row["PERIODO"] != "24M" or row["DATA"] != "24-26":
            raise ValueError("unexpected_consolidated_period")
        # The consolidated source rounds some physical metrics to whole units.
        # Keep them as supplied, report discrepancies, never recompute volumes.
        b, size, litres, c9l = [Decimal(numeric[key]) if numeric[key] is not None else None
                               for key in ("GARRAFAS", "TAM. GARRAFA (L)", "LITROS", "CX9L")]
        if any(value is None for value in (b, litres, c9l, numeric["FATURAMENTO"])):
            warnings["consolidated_missing_metrics_preserved_as_null"] += 1
        if b is not None and litres is not None \
                and abs(litres - b * size) > max(Decimal(".02"), abs(b * size) * Decimal(".02")):
            warnings["consolidated_litres_rounding_or_discrepancy"] += 1
        if c9l is not None and litres is not None \
                and abs(c9l - litres / 9) > max(Decimal(".02"), abs(litres / 9) * Decimal(".02")):
            warnings["consolidated_c9l_rounding_or_discrepancy"] += 1
        output["consolidated"].append(consolidated_row(row, numeric))

    seen = set()
    for row in xlsx_rows(monthly):
        numeric = validate_common(row)
        if row["ANO"] != "2026" or MONTHS.get(row["MÊS"]) != row["DATA"]:
            raise ValueError("unexpected_monthly_period")
        identity = (row["DATA"], row["Código Barras SKU"])
        if identity in seen:
            raise ValueError("duplicate_monthly_identity")
        seen.add(identity)
        b, size, litres, c9l, price, value = [Decimal(numeric[key]) for key in
            ("GARRAFAS", "TAM. GARRAFA (L)", "LITROS", "CX9L", "PREÇO", "FATURAMENTO")]
        if abs(litres - b * size) > max(Decimal(".02"), abs(b * size) * Decimal(".02")):
            raise ValueError("monthly_litres_mismatch")
        if abs(c9l - litres / 9) > max(Decimal(".02"), abs(litres / 9) * Decimal(".02")):
            raise ValueError("monthly_c9l_mismatch")
        if abs(value - b * price) > max(Decimal("1"), abs(value) * Decimal(".02")):
            raise ValueError("monthly_value_mismatch")
        output["monthly"].append({**row, **numeric})

    counts = collections.Counter(row["DATA"] for row in output["monthly"])
    if not output["consolidated"] or set(counts) != {"202609", "202610"}:
        raise ValueError("incomplete_input")
    output["manifest"] = {
        "scope": "replace_all_consolidated_replace_202609_add_202610",
        "consolidated_source": "SCANTECH",
        "counts": {"consolidated": len(output["consolidated"]), "monthly": dict(counts)},
        "warnings": dict(warnings),
        "input_sha256": {key: hashlib.sha256(Path(path).read_bytes()).hexdigest()
                         for key, path in (("consolidated", consolidated), ("monthly", monthly))},
    }
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--consolidated", required=True)
    parser.add_argument("--monthly", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    result = prepare(args.consolidated, args.monthly)
    path = Path(args.output)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    path.chmod(0o600)
    print(json.dumps(result["manifest"], ensure_ascii=False))
