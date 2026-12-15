"""Create the frontend's static data file from the local crawling pilot CSVs."""

import argparse
import csv
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path


def read_rows(path: Path):
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def number(value):
    return float(value) if value else None


ROOF_CLASSES = ("F", "W", "P", "X")


def read_roof_predictions(directory: Path):
    """Read CNN roof labels per building-register PK. Image file names are dropped on purpose."""
    predictions = {}
    # macOS may store Korean file names decomposed (NFD), so compare normalized names.
    paths = [path for path in directory.glob("*/*.csv")
             if unicodedata.normalize("NFC", path.name) == "지붕분류_예측.csv"]
    for path in sorted(paths):
        for row in read_rows(path):
            key = row["관리건축물대장PK"]
            if not key:
                continue
            if key in predictions:
                raise ValueError(f"Duplicate roof prediction for building {key}")
            if row["예측"] not in ROOF_CLASSES:
                raise ValueError(f"Unknown roof class {row['예측']!r} for building {key}")
            predictions[key] = {"cnnRoof": row["예측"], "cnnConfidence": round(float(row["확신도"]), 3)}
    if not predictions:
        raise ValueError(f"No 지붕분류_예측.csv found under {directory}")
    accuracy = None
    report = next((path for path in directory.glob("*.txt")
                   if unicodedata.normalize("NFC", path.name) == "성능.txt"), None)
    if report:
        match = re.search(r"앙상블.*?무작위 표본 정확도 ([0-9.]+)", report.read_text(encoding="utf-8"))
        accuracy = float(match.group(1)) if match else None
    return predictions, accuracy


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path, help="영도구_시범자료 directory")
    parser.add_argument("--roof", type=Path, help="CNN 지붕 판독 결과 directory (정사영상_분석_v4)")
    args = parser.parse_args()
    source = args.source

    summary = read_rows(source / "영도구_조사권역_원본요약.csv")
    population = read_rows(source / "영도구_신선동_봉래2동_senior_population.csv")
    singles = read_rows(source / "영도구_신선동_봉래2동_senior_single.csv")
    weather = read_rows(source / "영도구_영도AWS_여름철.csv")
    buildings = read_rows(source / "영도구_신선동_봉래2동_건축물대장_법정동근사.csv")
    metadata = json.loads((source / "수집_메타데이터.json").read_text(encoding="utf-8"))

    single_by_key = {(row["eupmyeondong"], row["year"]): row for row in singles}
    demographics = [
        {
            "district": row["eupmyeondong"],
            "year": int(row["year"]),
            "population": int(row["senior_population"]),
            "singleHouseholds": int(single_by_key[(row["eupmyeondong"], row["year"])]["senior_single_households"]),
        }
        for row in population
    ]

    by_year = defaultdict(list)
    for row in weather:
        if row["max_temp"]:
            by_year[int(row["date"][:4])].append(float(row["max_temp"]))
    summer = [
        {"year": year, "days": len(values), "meanDailyMax": round(sum(values) / len(values), 1),
         "daysAtLeast30": sum(value >= 30 for value in values), "highest": max(values)}
        for year, values in sorted(by_year.items())
    ]

    areas = [
        {"district": row["조사권역_근사"].replace("권_근사", ""),
         "rows": int(row["표제부_행수"]), "detachedRows": int(row["단독주택_행수"]),
         "mappedRows": int(row["도형있는_행수"]), "concreteRoofRows": int(row["콘크리트지붕_행수"]),
         "slateRoofRows": int(row["슬레이트지붕_행수"])}
        for row in summary
    ]

    predictions, accuracy = read_roof_predictions(args.roof) if args.roof else ({}, None)

    records = [
        {"district": row["조사권역_근사"].replace("권_근사", ""),
         "legalDong": row["법정동명"], "address": row["도로명대지위치"] or row["대지위치"],
         "use": row["주용도코드명"] or "미기재", "roof": row["지붕코드명"] or "미기재",
         "area": number(row["건축면적(㎡)"]), "hasGeometry": row["GIS결합상태"] != "도형없음",
         **predictions.get(row["관리건축물대장PK"], {"cnnRoof": None, "cnnConfidence": None})}
        for row in buildings
    ]

    # A partial or mismatched CSV must not silently become the published dashboard.
    area_counts = Counter(row["district"] for row in records)
    mapped_counts = Counter(row["district"] for row in records if row["hasGeometry"])
    for area in areas:
        district = area["district"]
        if area_counts[district] != area["rows"] or mapped_counts[district] != area["mappedRows"]:
            raise ValueError(f"Building summary does not match source rows for {district}")
    if len(demographics) != len(single_by_key) or len(demographics) != len({(row["district"], row["year"]) for row in demographics}):
        raise ValueError("Population and single-household series do not match")
    if sum(item["days"] for item in summer) != len(weather):
        raise ValueError("Weather series contains missing daily maximum temperatures")

    roof_model = None
    if args.roof:
        roof_model = {"model": "CNN 3종 × 5-fold 앙상블", "accuracy": accuracy,
                      "matchedRows": sum(row["cnnRoof"] is not None for row in records)}

    payload = {"generatedAt": metadata["generated_at"], "areas": areas,
               "demographics": demographics, "summer": summer, "roofModel": roof_model, "records": records}
    output = Path(__file__).resolve().parents[1] / "public/data/pilot.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {output}: {len(records)} building registry rows"
          + (f", CNN roof labels on {roof_model['matchedRows']}" if roof_model else ""))


if __name__ == "__main__":
    main()
