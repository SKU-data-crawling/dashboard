"""Create the frontend's static data file from the local crawling pilot CSVs."""

import argparse
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path


def read_rows(path: Path):
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def number(value):
    return float(value) if value else None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path, help="영도구_시범자료 directory")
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

    records = [
        {"district": row["조사권역_근사"].replace("권_근사", ""),
         "legalDong": row["법정동명"], "address": row["도로명대지위치"] or row["대지위치"],
         "use": row["주용도코드명"] or "미기재", "roof": row["지붕코드명"] or "미기재",
         "area": number(row["건축면적(㎡)"]), "hasGeometry": row["GIS결합상태"] != "도형없음"}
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

    payload = {"generatedAt": metadata["generated_at"], "areas": areas,
               "demographics": demographics, "summer": summer, "records": records}
    output = Path(__file__).resolve().parents[1] / "public/data/pilot.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {output}: {len(records)} building registry rows")


if __name__ == "__main__":
    main()
