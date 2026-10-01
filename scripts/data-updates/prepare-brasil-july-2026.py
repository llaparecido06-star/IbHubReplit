"""Prepare the authorized July slice without changing the uploaded source."""

import argparse
import collections
import csv
import hashlib
import json
import re
from decimal import Decimal
from pathlib import Path

ALIASES = {
    "DESCRICAO_NCM": "NCM",
    "LITRO / GF": "TAMANHO DE GARRAFA",
    "US$/C9L": "US/C9L",
    "SEG PREÇO FOB / C9L": "SEGMENTAÇÃO POR US$ / CX9L",
    "SEG": "TIPO DE SEGMENTAÇÃO",
    "MARCA COMPLETA": "ROTULO",
    "MARCA RELATORIO": "EXPORTADOR",
    "PROVÁVEL DISTRIBUIDOR": "IMPORTADOR",
    "DISTRIBUIÇÃO": "TIPO DE DISTRIBUIÇÃO",
}
NUMERICS = {
    "FOB US$", "TAMANHO DE GARRAFA", "GARRAFAS",
    "LITRO TOTAL", "C9L", "US/C9L",
}


def number(value):
    value = re.sub(r"^\$\s*", "", value.strip())
    if "," in value:
        value = value.replace(".", "").replace(",", ".")
    result = Decimal(value)
    if not result.is_finite() or result < 0:
        raise ValueError("Invalid numeric value")
    return format(result, "f")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source")
    parser.add_argument("output")
    args = parser.parse_args()
    rows = []
    seen = set()
    repeated = 0
    corrected = 0
    products = collections.Counter()
    totals = {key: Decimal(0) for key in NUMERICS}
    with open(args.source, encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle, delimiter=";")
        for line, source in enumerate(reader, 2):
            if source.get("DATA") != "202607":
                continue
            if source["ANO"] != "2026" or source["MÊS"] != "G-JUL":
                raise ValueError(f"Inconsistent period at source line {line}")
            fingerprint = hashlib.sha256(json.dumps(
                source, ensure_ascii=False, sort_keys=True
            ).encode()).digest()
            if fingerprint in seen:
                repeated += 1
            seen.add(fingerprint)
            row = {key: value for key, value in source.items() if key}
            corrected += int("$" in row["C9L"])
            for key in NUMERICS:
                row[key] = number(row[key])
                totals[key] += Decimal(row[key])
            row["ANO"] = int(row["ANO"])
            row["DATA"] = int(row["DATA"])
            for target, origin in ALIASES.items():
                row[target] = row[origin]
            row.pop("US/C9L")
            row["UNIDADE DESEMBARACO"] = None
            if abs(Decimal(row["C9L"]) - Decimal(row["LITRO TOTAL"]) / 9) > Decimal("0.011"):
                raise ValueError(f"Volume mismatch at source line {line}")
            products[row["NCM"]] += 1
            rows.append(row)
    if len(rows) != 7309:
        raise ValueError(f"Unexpected July row count: {len(rows)}")
    payload = {
        "source_sha256": hashlib.file_digest(open(args.source, "rb"), "sha256").hexdigest(),
        "period": 202607,
        "rows": rows,
        "totals": {key: format(value, "f") for key, value in totals.items()},
        "products": dict(products),
        "corrected_c9l": corrected,
        "repeated_rows_preserved": repeated,
    }
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    output.chmod(0o600)
    print(json.dumps({key: value for key, value in payload.items() if key not in ("rows", "totals")}))


if __name__ == "__main__":
    main()