"""Phase 6 Seasonal & Weather Predictive Failure Engine.

Evaluates ward complaint clusters, infrastructure asset condition scores, and
seasonal meteorological signals (Monsoon, Pre-Monsoon, Summer Heat, Winter Fog)
to forecast cascading failures and persist updated PredictiveAlert records.
Works out-of-the-box with USE_MOCK_AI=true without external weather API keys.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.models import Complaint, InfrastructureAsset, PredictiveAlert, Ward

SEASON_WEATHER_PROFILES: dict[str, dict] = {
    "monsoon": {
        "label": "Monsoon Heavy Rain",
        "rainfall_mm_24h": 52.0,
        "temp_c": 29.0,
        "humidity_pct": 84,
        "wind_kmh": 24,
        "summary": "Heavy monsoon forecast (52mm/24h, 84% humidity)",
    },
    "pre_monsoon": {
        "label": "Pre-Monsoon Squall",
        "rainfall_mm_24h": 18.0,
        "temp_c": 37.0,
        "humidity_pct": 58,
        "wind_kmh": 34,
        "summary": "Pre-monsoon thunderstorm & gusty winds (18mm/24h, 34 km/h)",
    },
    "summer_heat": {
        "label": "Peak Summer Heatwave",
        "rainfall_mm_24h": 0.0,
        "temp_c": 44.5,
        "humidity_pct": 22,
        "wind_kmh": 19,
        "summary": "Severe heatwave (44.5°C) driving peak water demand & thermal asphalt stress",
    },
    "winter_fog": {
        "label": "Winter Fog & Dew",
        "rainfall_mm_24h": 2.0,
        "temp_c": 11.0,
        "humidity_pct": 78,
        "wind_kmh": 9,
        "summary": "Dense morning fog & condensation (11°C, 78% humidity)",
    },
}


def resolve_season(season: str | None = None) -> str:
    if season and season in SEASON_WEATHER_PROFILES:
        return season
    month = datetime.now(timezone.utc).month
    if month in {7, 8, 9}:
        return "monsoon"
    if month in {5, 6}:
        return "pre_monsoon"
    if month in {3, 4}:
        return "summer_heat"
    return "winter_fog"


def get_ward_weather_signal(
    *,
    season: str | None = None,
    rainfall_mm_override: float | None = None,
    temp_c_override: float | None = None,
) -> dict:
    """Build seasonal weather signal (mock-safe default when OPENWEATHER_API_KEY is unset)."""
    resolved = resolve_season(season)
    base = dict(SEASON_WEATHER_PROFILES[resolved])
    rainfall = rainfall_mm_override if rainfall_mm_override is not None else float(base["rainfall_mm_24h"])
    temp_c = temp_c_override if temp_c_override is not None else float(base["temp_c"])

    settings = get_settings()
    return {
        "season": resolved,
        "season_label": base["label"],
        "rainfall_mm_24h": round(rainfall, 1),
        "temp_c": round(temp_c, 1),
        "humidity_pct": base["humidity_pct"],
        "wind_kmh": base["wind_kmh"],
        "weather_trigger": (
            f"{base['label']}: {rainfall:.0f}mm/24h rain, {temp_c:.1f}°C"
            if rainfall > 0
            else f"{base['label']}: {temp_c:.1f}°C, {base['humidity_pct']}% humidity"
        ),
        "provider": "mock_jaipur_climate" if settings.use_mock_ai else "jaipur_weather_signal",
    }


def _build_ward_forecast(
    ward: Ward,
    ward_complaints: list[Complaint],
    ward_assets: list[InfrastructureAsset],
    weather: dict,
) -> dict:
    active = [c for c in ward_complaints if c.status != "Resolved"]
    cat_counts = Counter(c.category for c in active)
    season = weather["season"]
    rain = weather["rainfall_mm_24h"]
    temp = weather["temp_c"]

    worst_asset = min(ward_assets, key=lambda a: a.condition_score) if ward_assets else None
    min_condition = worst_asset.condition_score if worst_asset else 72

    # Determine dominant hazard & seasonal multiplier
    drainage_or_road = cat_counts["drainage"] + cat_counts["damaged_road"] + cat_counts["infrastructure_damage"]
    water_load = cat_counts["water_leak"]
    light_load = cat_counts["broken_streetlight"]

    risk_score = 18
    risk_score += len(active) * 11
    risk_score += sum(10 for c in active if c.severity in {"high", "critical"})
    risk_score += max(0, 65 - min_condition) * 0.7

    if season in {"monsoon", "pre_monsoon"} or rain >= 20.0:
        risk_score += min(32.0, rain * 0.55) + drainage_or_road * 8
    elif season == "summer_heat" or temp >= 40.0:
        risk_score += 14 + water_load * 12 + cat_counts["garbage"] * 6
    else:
        risk_score += 8 + light_load * 10 + cat_counts["damaged_road"] * 6

    risk_score = min(98, round(risk_score))

    if risk_score >= 68:
        risk_level = "red"
    elif risk_score >= 42:
        risk_level = "orange"
    else:
        risk_level = "green"

    confidence = round(min(0.96, max(0.58, 0.56 + (risk_score / 220.0) + (0.04 if worst_asset else 0.0))), 2)

    if (season in {"monsoon", "pre_monsoon"} or rain >= 15.0) and (
        drainage_or_road > 0 or (worst_asset and worst_asset.asset_type in {"storm_drain", "road_segment"})
    ):
        asset_name = worst_asset.name if worst_asset else f"{ward.name} storm culvert"
        predicted_issue = "Monsoon Waterlogging & Road Sub-Base Cave-In"
        failure_chain = [
            f"Degraded asset ({asset_name}, score {min_condition}/100)",
            f"Runoff surge from {rain:.0f}mm/24h rainfall",
            "Culvert surcharge → road sub-base saturation & pothole expansion",
        ]
        preventive_action = f"Pre-clear silt traps at {asset_name} and stage cold-mix asphalt patching team."
    elif (season == "summer_heat" or temp >= 40.0) and (
        water_load > 0 or (worst_asset and worst_asset.asset_type == "water_main")
    ):
        asset_name = worst_asset.name if worst_asset else f"{ward.name} water main"
        predicted_issue = "Peak Summer Water Main Joint Burst & Supply Drop"
        failure_chain = [
            f"Thermal soil contraction around {asset_name} (score {min_condition}/100)",
            f"Peak summer pumping pressure at {temp:.1f}°C",
            "Gasket blowout → potable water wastage & roadway undermining",
        ]
        preventive_action = f"Inspect pressure valves and clamp joints along {asset_name}."
    elif light_load > 0 or (worst_asset and worst_asset.asset_type == "streetlight_feeder"):
        asset_name = worst_asset.name if worst_asset else f"{ward.name} feeder pillar"
        predicted_issue = (
            "Fog-Induced Low Visibility & Feeder Tripping Risk"
            if season == "winter_fog"
            else "Feeder Moisture Ingress & Corridor Blackout Risk"
        )
        failure_chain = [
            f"Feeder load stress at {asset_name} (score {min_condition}/100)",
            f"Ambient moisture / condensation ({weather['humidity_pct']}% humidity)",
            "Junction MCB trip → dark pedestrian crossing hazard",
        ]
        preventive_action = f"Seal junction boxes and test earth-leakage breakers at {asset_name}."
    else:
        predicted_issue = f"Routine Preventive Monitoring ({weather['season_label']})"
        failure_chain = [
            f"Low active complaint pressure ({len(active)} open) in {ward.name}",
            f"Asset baseline condition {min_condition}/100 under {weather['season_label']}",
        ]
        preventive_action = "Continue scheduled weekly ward patrol and preventive drain sweeping."

    return {
        "ward_id": ward.id,
        "ward_name": ward.name,
        "risk_level": risk_level,
        "risk_score": risk_score,
        "predicted_issue": predicted_issue,
        "failure_chain": failure_chain,
        "weather_trigger": weather["weather_trigger"],
        "confidence": confidence,
        "recommended_preventive_action": preventive_action,
        "active_complaint_count": len(active),
        "lowest_asset_condition": min_condition,
        "linked_asset_ids": [a.id for a in ward_assets],
    }


def run_predictive_failure_engine(
    db: Session,
    *,
    season: str | None = None,
    rainfall_mm_override: float | None = None,
    temp_c_override: float | None = None,
    persist: bool = True,
) -> dict:
    """Run seasonal/weather failure prediction across all wards and optionally persist PredictiveAlert rows."""
    weather = get_ward_weather_signal(
        season=season,
        rainfall_mm_override=rainfall_mm_override,
        temp_c_override=temp_c_override,
    )

    wards = db.scalars(select(Ward).order_by(Ward.id)).all()
    complaints = db.scalars(select(Complaint)).all()
    assets = db.scalars(select(InfrastructureAsset)).all()

    complaints_by_ward: dict[str, list[Complaint]] = defaultdict(list)
    for c in complaints:
        complaints_by_ward[c.ward_id].append(c)

    assets_by_ward: dict[str, list[InfrastructureAsset]] = defaultdict(list)
    for a in assets:
        assets_by_ward[a.ward_id].append(a)

    existing_alerts = {a.ward_id: a for a in db.scalars(select(PredictiveAlert)).all()}
    now = datetime.now(timezone.utc)
    valid_until = now + timedelta(days=5)

    forecasts = []
    for idx, ward in enumerate(wards, start=1):
        forecast = _build_ward_forecast(
            ward,
            complaints_by_ward.get(ward.id, []),
            assets_by_ward.get(ward.id, []),
            weather,
        )

        if persist:
            alert = existing_alerts.get(ward.id)
            if alert is None:
                alert = PredictiveAlert(
                    id=f"RISK-JPR-{idx:02d}" if f"RISK-JPR-{idx:02d}" not in {a.id for a in existing_alerts.values()} else f"RISK-{ward.id}",
                    ward_id=ward.id,
                    risk_level=forecast["risk_level"],
                    predicted_issue=forecast["predicted_issue"],
                    failure_chain=forecast["failure_chain"],
                    weather_trigger=forecast["weather_trigger"],
                    confidence=forecast["confidence"],
                    valid_until=valid_until,
                )
            else:
                alert.risk_level = forecast["risk_level"]
                alert.predicted_issue = forecast["predicted_issue"]
                alert.failure_chain = forecast["failure_chain"]
                alert.weather_trigger = forecast["weather_trigger"]
                alert.confidence = forecast["confidence"]
                alert.valid_until = valid_until
            db.add(alert)
            forecast["alert_id"] = alert.id
        else:
            forecast["alert_id"] = existing_alerts[ward.id].id if ward.id in existing_alerts else None

        forecasts.append(forecast)

    if persist:
        db.commit()

    risk_counts = Counter(f["risk_level"] for f in forecasts)
    return {
        "weather_context": weather,
        "summary": {
            "total_wards": len(forecasts),
            "red_alerts": risk_counts.get("red", 0),
            "orange_alerts": risk_counts.get("orange", 0),
            "green_alerts": risk_counts.get("green", 0),
            "persisted": persist,
        },
        "forecasts": forecasts,
    }
