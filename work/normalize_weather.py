#!/usr/bin/env python3
import json
import ssl
import time
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
INPUT_FILE = ROOT / "sample" / "input-1.txt"
OUTPUT_FILE = ROOT / "work" / "normalized-weather.json"
CACHE_DIR = ROOT / "work" / ".cache"
STATE_FILE = CACHE_DIR / "last_request.json"
KST = ZoneInfo("Asia/Seoul")
MIN_INTERVAL_SECONDS = 2

FIXED_CITIES = {
    "서울": (37.5665, 126.9780),
    "부산": (35.1796, 129.0756),
    "대구": (35.8714, 128.6014),
    "인천": (37.4563, 126.7052),
    "광주": (35.1595, 126.8526),
    "대전": (36.3504, 127.3845),
    "울산": (35.5384, 129.3114),
    "세종": (36.4800, 127.2890),
    "수원": (37.2636, 127.0286),
    "제주": (33.4996, 126.5312),
}

STYLES = {"안꾸": "plain", "꾸안꾸": "soft", "꾸꾸": "dressed"}
THRESHOLDS = {"cold_c": 5, "very_cold_c": 1, "windy_m_s": 8.0}


def parse_input(path):
    fields = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if ":" in line:
            key, value = line.split(":", 1)
            fields[key.strip()] = value.strip()
    return fields


def validate(region, activity, style):
    errors = []
    if region not in FIXED_CITIES:
        errors.append(f"목록에 없는 도시예요: {region}")
    try:
        activity = int(activity)
    except (TypeError, ValueError):
        return errors, None
    if not 1 <= activity <= 5:
        errors.append(f"활동은 1~5 사이여야 해요: {activity}")
    if style not in STYLES:
        errors.append(f"꾸밈은 안꾸·꾸안꾸·꾸꾸 중 하나여야 해요: {style}")
    return errors, activity


def parse_time(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def fmt(dt):
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def fmt_kst(dt):
    return dt.astimezone(KST).isoformat()


def unique_user_agent():
    run_id = uuid.uuid4().hex[:8]
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    return f"outfit-dev/1.0 (task-1 weather normalization; run={run_id}; {stamp})"


def wait_for_interval():
    if not STATE_FILE.exists():
        return None, None
    try:
        last = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        last_at = parse_time(last["requested_at"])
    except (json.JSONDecodeError, KeyError, ValueError):
        return None, None
    elapsed = (datetime.now(timezone.utc) - last_at).total_seconds()
    if elapsed < MIN_INTERVAL_SECONDS:
        time.sleep(MIN_INTERVAL_SECONDS - elapsed)
    return fmt(last_at), round(elapsed, 2)


def ssl_context():
    candidates = [
        "/etc/ssl/cert.pem",
        "/usr/local/etc/openssl/cert.pem",
        ssl.get_default_verify_paths().openssl_cafile,
    ]
    for path in candidates:
        if path and Path(path).exists():
            return ssl.create_default_context(cafile=path)
    return ssl.create_default_context()


def fetch_forecast(lat, lon):
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    url = (
        "https://api.met.no/weatherapi/locationforecast/2.0/complete"
        f"?lat={lat}&lon={lon}"
    )
    user_agent = unique_user_agent()
    last_at, interval = wait_for_interval()
    requested_at = datetime.now(timezone.utc)
    headers = {"User-Agent": user_agent, "Accept": "application/json"}

    last_error = None
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(request, timeout=20, context=ssl_context()) as response:
                raw = response.read()
                status = response.status
            break
        except Exception as error:
            last_error = error
            time.sleep(2 * (attempt + 1))
    else:
        raise RuntimeError(f"날씨 API 요청 실패: {last_error}")

    completed_at = datetime.now(timezone.utc)
    stamp = completed_at.strftime("%Y%m%dT%H%M%SZ")
    raw_path = CACHE_DIR / f"seoul-{stamp}.json"
    raw_path.write_bytes(raw)

    STATE_FILE.write_text(
        json.dumps(
            {
                "requested_at": fmt(requested_at),
                "user_agent": user_agent,
                "status": status,
                "raw_response": str(raw_path.relative_to(ROOT)),
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    data = json.loads(raw)
    return {
        "endpoint": url,
        "requested_at": fmt(requested_at),
        "completed_at": fmt(completed_at),
        "http_status": status,
        "user_agent": user_agent,
        "previous_request_at": last_at,
        "interval_seconds": interval,
        "data_updated_at": data.get("properties", {}).get("meta", {}).get("updated_at"),
        "raw_response": str(raw_path.relative_to(ROOT)),
    }, data


def build_hourly(timeseries):
    rows = []
    for entry in timeseries:
        data = entry.get("data", {})
        instant = data.get("instant", {}).get("details", {})
        period = data.get("next_1_hours", {})
        details = period.get("details", {})
        summary = period.get("summary", {})
        amount = details.get("precipitation_amount")
        amount = 0.0 if amount is None else float(amount)
        symbol = summary.get("symbol_code", "unknown")
        wet = amount > 0 or "rain" in symbol or "snow" in symbol
        moment = parse_time(entry["time"])
        rows.append(
            {
                "time": fmt(moment),
                "time_local": fmt_kst(moment),
                "temperature_c": instant.get("air_temperature"),
                "apparent_temperature_c": instant.get("apparent_air_temperature"),
                "wind_speed_m_s": instant.get("wind_speed"),
                "wind_direction_deg": instant.get("wind_from_direction"),
                "precipitation_mm": round(amount, 2),
                "symbol_code": symbol,
                "is_rain_or_snow": wet,
            }
        )
    return rows


def build_periods(hourly):
    periods = []
    current = None
    for row in hourly:
        if row["is_rain_or_snow"]:
            if current is None:
                current = {"start": row["time"], "end": row["time"], "amount_mm": 0.0}
            current["end"] = row["time"]
            current["amount_mm"] = round(current["amount_mm"] + row["precipitation_mm"], 2)
        elif current is not None:
            periods.append(current)
            current = None
    if current is not None:
        periods.append(current)
    for period in periods:
        start = parse_time(period["start"])
        period["start_local"] = fmt_kst(start)
        end = parse_time(period["end"]) + timedelta(hours=1)
        period["end"] = fmt(end)
        period["end_local"] = fmt_kst(end)
        period["hours"] = int((end - start).total_seconds() // 3600)
    return periods


def main():
    fields = parse_input(INPUT_FILE)
    raw_text = INPUT_FILE.read_text(encoding="utf-8").strip()
    region = fields.get("지역", "")
    style = fields.get("꾸밈", "")
    errors, activity = validate(region, fields.get("활동", ""), style)

    if errors:
        result = {
            "task": 1,
            "generated_at": fmt(datetime.now(timezone.utc)),
            "source_file": str(INPUT_FILE.relative_to(ROOT)),
            "input": {
                "raw": raw_text,
                "region": region,
                "activity": fields.get("활동"),
                "style": style,
                "valid": False,
                "errors": errors,
            },
            "fixed_cities": [
                {"name": name, "lat": lat, "lon": lon} for name, (lat, lon) in FIXED_CITIES.items()
            ],
        }
        OUTPUT_FILE.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        print("\n".join(errors))
        raise SystemExit(1)

    lat, lon = FIXED_CITIES[region]
    api_info, data = fetch_forecast(lat, lon)
    timeseries = data["properties"]["timeseries"]
    first = timeseries[0]
    first_data = first.get("data", {})
    instant = first_data.get("instant", {}).get("details", {})
    period1 = first_data.get("next_1_hours", {})
    period6 = first_data.get("next_6_hours", {})
    period12 = first_data.get("next_12_hours", {})

    hourly = build_hourly(timeseries)
    periods = build_periods(hourly)
    current_amount = period1.get("details", {}).get("precipitation_amount")
    current_amount = 0.0 if current_amount is None else float(current_amount)
    temp = instant.get("air_temperature")
    wind = instant.get("wind_speed")
    symbol = period1.get("summary", {}).get("symbol_code") or ""
    wet_now = current_amount > 0 or "rain" in symbol or "snow" in symbol

    flags = {
        "cold": temp is not None and temp <= THRESHOLDS["cold_c"],
        "very_cold": temp is not None and temp <= THRESHOLDS["very_cold_c"],
        "windy": wind is not None and wind >= THRESHOLDS["windy_m_s"],
        "wet": wet_now or bool(periods),
    }
    timing = "비/눈 없음" if not periods else f"비/눈 {len(periods)}회, {periods[0]['start_local']}부터"

    checks = [
        {"name": "고정 도시 10개", "ok": len(FIXED_CITIES) == 10 and len(set(FIXED_CITIES)) == 10},
        {"name": "입력 도시·활동·꾸밈 유효", "ok": not errors},
        {"name": "응답 시간 확인", "ok": api_info["http_status"] == 200},
        {"name": "고유 User-Agent", "ok": bool(api_info["user_agent"]) and "run=" in api_info["user_agent"]},
        {"name": "호출 간격 준수", "ok": api_info["interval_seconds"] is None or api_info["interval_seconds"] >= MIN_INTERVAL_SECONDS},
    ]

    result = {
        "task": 1,
        "generated_at": fmt(datetime.now(timezone.utc)),
        "source_file": str(INPUT_FILE.relative_to(ROOT)),
        "input": {
            "raw": raw_text,
            "region": region,
            "activity": activity,
            "style": style,
            "style_key": STYLES[style],
            "valid": True,
            "errors": [],
        },
        "fixed_cities": [
            {"name": name, "lat": lat, "lon": lon} for name, (lat, lon) in FIXED_CITIES.items()
        ],
        "api": api_info,
        "weather": {
            "time": fmt(parse_time(first["time"])),
            "time_local": fmt_kst(parse_time(first["time"])),
            "temperature_c": temp,
            "apparent_temperature_c": instant.get("apparent_air_temperature"),
            "wind_speed_m_s": wind,
            "wind_direction_deg": instant.get("wind_from_direction"),
            "precipitation_mm": round(current_amount, 2),
            "symbol_code": period1.get("summary", {}).get("symbol_code", "unknown"),
            "is_rain_or_snow": wet_now,
            "next_1_hours_mm": round(current_amount, 2),
            "next_6_hours_mm": round(
                float(period6.get("details", {}).get("precipitation_amount") or 0.0), 2
            ),
            "next_12_hours_mm": (
                None
                if period12.get("details", {}).get("precipitation_amount") is None
                else round(float(period12["details"]["precipitation_amount"]), 2)
            ),
            "periods": periods,
        },
        "normalized": {
            "temperature_c": temp,
            "wind_speed_m_s": wind,
            "precipitation_mm": round(current_amount, 2),
            "timing": timing,
            "thresholds": THRESHOLDS,
            "flags": flags,
        },
        "hourly": hourly[:48],
        "validation": {
            "city_count": len(FIXED_CITIES),
            "accepted": {"region": region, "activity": activity, "style": style},
            "checks": checks,
            "self_tests": {
                "list_city_accepted": not validate("부산", 3, "꾸안꾸")[0],
                "outside_city_rejected": bool(validate("런던", 3, "꾸안꾸")[0]),
                "activity_out_of_range_rejected": bool(validate("서울", 6, "꾸안꾸")[0]),
                "style_out_of_range_rejected": bool(validate("서울", 3, "꾸밈없음")[0]),
            },
        },
    }

    OUTPUT_FILE.write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps({
        "output": str(OUTPUT_FILE.relative_to(ROOT)),
        "input": result["input"],
        "temperature_c": temp,
        "wind_speed_m_s": wind,
        "precipitation_mm": round(current_amount, 2),
        "periods": periods,
        "checks": checks,
        "self_tests": result["validation"]["self_tests"],
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()