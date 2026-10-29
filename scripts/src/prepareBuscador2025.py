"""Extract only catalogue relationships, never monetary metrics, from 2025 XLSX."""
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
REQUIRED = {"ANO", "DATA", "ROTULO", "EXPORTADOR", "IMPORTADOR",
            "PAIS ORIGEM", "TIPO DE DISTRIBUIÇÃO"}


def prepare(path):
    strings, years, periods = [], Counter(), Counter()
    rows = {"wine_imports": set(), "bi_exportadores": set(), "bi_importadores": set()}
    total = 0
    with ZipFile(path) as archive:
        if any(i.file_size > 160_000_000 for i in archive.infolist()):
            raise ValueError("Workbook entry exceeds the bounded input contract")
        with archive.open("xl/sharedStrings.xml") as stream:
            for _, element in ET.iterparse(stream, events=("end",)):
                if element.tag.endswith("}si"):
                    strings.append("".join(element.itertext()))
                    element.clear()
        headers = None
        with archive.open("xl/worksheets/sheet1.xml") as stream:
            for _, element in ET.iterparse(stream, events=("end",)):
                if not element.tag.endswith("}row"):
                    continue
                cells = {}
                for cell in element:
                    column = re.match("[A-Z]+", cell.attrib["r"]).group()
                    if cell.find("m:f", NS) is not None and (headers is None or headers.get(column) in REQUIRED):
                        raise ValueError("Formula cells need explicit review")
                    value = cell.findtext("m:v", namespaces=NS) or cell.findtext("m:is/m:t", namespaces=NS) or ""
                    if cell.attrib.get("t") == "s":
                        value = strings[int(value)]
                    cells[column] = re.sub(r"\s+", " ", value).strip()
                element.clear()
                if headers is None:
                    headers = cells
                    if not REQUIRED <= set(headers.values()):
                        raise ValueError("Missing catalogue columns")
                    continue
                if not any(cells.values()):
                    continue
                record = {header: cells.get(column, "") for column, header in headers.items()}
                if any(not record[k] for k in REQUIRED):
                    raise ValueError("Incomplete catalogue row")
                if record["ANO"] != "2025" or not re.fullmatch(r"2025(0[1-9]|1[0-2])", record["DATA"]):
                    raise ValueError("This operation is restricted to 2025")
                total += 1
                years[record["ANO"]] += 1
                periods[record["DATA"]] += 1
                label, exporter, importer, country, segment = (
                    record[k] for k in ("ROTULO", "EXPORTADOR", "IMPORTADOR",
                                       "PAIS ORIGEM", "TIPO DE DISTRIBUIÇÃO"))
                # Country retains the existing catalogue's PRODUCT-ORIGIN
                # meaning; acquisition country is not substituted for it.
                rows["wine_imports"].add((label, exporter, importer, country))
                rows["bi_exportadores"].add((exporter, country, importer))
                rows["bi_importadores"].add((importer, country, segment, exporter))
    if not total or set(periods) != {f"2025{m:02d}" for m in range(1, 13)}:
        raise ValueError("Expected a complete, nonempty 2025 catalogue")
    with open(path, "rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    return {"sourceSha256": digest, "sourceFile": Path(path).name,
            "summary": {"sourceRows": total, "years": dict(years), "periods": dict(sorted(periods.items()))},
            "data": {table: sorted(values) for table, values in rows.items()}}


if __name__ == "__main__":
    source, target = sys.argv[1:]
    data = prepare(source)
    with open(target, "w") as stream:
        json.dump(data, stream, ensure_ascii=False)
    print(json.dumps({"prepared": True, **data["summary"],
                      "relationships": {k: len(v) for k, v in data["data"].items()}}))
