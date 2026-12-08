use std::{net::IpAddr, str::FromStr};

use bigdecimal::BigDecimal;
use chrono::{DateTime, NaiveDate, NaiveDateTime, NaiveTime, Utc};
use num_bigint::BigInt;
use scylla::{
    frame::response::result::{CollectionType, ColumnType, NativeType},
    value::{Counter, CqlDate, CqlDecimal, CqlDuration, CqlTime, CqlTimestamp, CqlValue},
};
use serde_json::{json, Map, Value};
use uuid::Uuid;

use crate::error::AppError;

const MAX_SAFE_INTEGER: i64 = 9_007_199_254_740_991;
const NANOS_PER_SECOND: i64 = 1_000_000_000;
const DURATION_NANO_UNITS: [(&str, i64); 6] = [
    ("h", 3_600 * NANOS_PER_SECOND),
    ("m", 60 * NANOS_PER_SECOND),
    ("s", NANOS_PER_SECOND),
    ("ms", 1_000_000),
    ("us", 1_000),
    ("ns", 1),
];

pub fn type_name(column_type: &ColumnType) -> String {
    match column_type {
        ColumnType::Native(native) => format!("{native:?}").to_lowercase(),
        ColumnType::Collection { typ, .. } => match typ {
            CollectionType::List(item) => format!("list<{}>", type_name(item)),
            CollectionType::Set(item) => format!("set<{}>", type_name(item)),
            CollectionType::Map(key, value) => {
                format!("map<{}, {}>", type_name(key), type_name(value))
            }
            _ => "collection".to_string(),
        },
        ColumnType::Vector { typ, dimensions } => {
            format!("vector<{}, {dimensions}>", type_name(typ))
        }
        ColumnType::UserDefinedType { definition, .. } => definition.name.to_string(),
        ColumnType::Tuple(items) => {
            let inner: Vec<String> = items.iter().map(type_name).collect();
            format!("tuple<{}>", inner.join(", "))
        }
        _ => "unknown".to_string(),
    }
}

fn safe_integer(number: i64) -> Value {
    let is_safe = (-MAX_SAFE_INTEGER..=MAX_SAFE_INTEGER).contains(&number);

    if is_safe {
        json!(number)
    } else {
        Value::String(number.to_string())
    }
}

fn float_value(text: String) -> Value {
    text.parse::<f64>()
        .ok()
        .and_then(serde_json::Number::from_f64)
        .map_or(Value::String(text), Value::Number)
}

fn format_duration(duration: CqlDuration) -> String {
    let is_negative = duration.months < 0 || duration.days < 0 || duration.nanoseconds < 0;
    let sign = if is_negative { "-" } else { "" };

    format!(
        "{sign}{}mo{}d{}ns",
        duration.months.unsigned_abs(),
        duration.days.unsigned_abs(),
        duration.nanoseconds.unsigned_abs()
    )
}

fn map_key(value: &CqlValue) -> String {
    match to_json(Some(value)) {
        Value::String(text) => text,
        other => other.to_string(),
    }
}

pub fn to_json(value: Option<&CqlValue>) -> Value {
    let Some(value) = value else {
        return Value::Null;
    };

    match value {
        CqlValue::Ascii(text) | CqlValue::Text(text) => Value::String(text.clone()),
        CqlValue::Boolean(flag) => Value::Bool(*flag),
        CqlValue::TinyInt(number) => json!(number),
        CqlValue::SmallInt(number) => json!(number),
        CqlValue::Int(number) => json!(number),
        CqlValue::BigInt(number) => safe_integer(*number),
        CqlValue::Counter(counter) => safe_integer(counter.0),
        CqlValue::Float(number) => float_value(number.to_string()),
        CqlValue::Double(number) => float_value(number.to_string()),
        CqlValue::Decimal(decimal) => {
            Value::String(BigDecimal::from(decimal.clone()).to_plain_string())
        }
        CqlValue::Varint(number) => Value::String(BigInt::from(number.clone()).to_string()),
        CqlValue::Uuid(id) => Value::String(id.to_string()),
        CqlValue::Timeuuid(id) => Value::String(Uuid::from(*id).to_string()),
        CqlValue::Inet(address) => Value::String(address.to_string()),
        CqlValue::Blob(bytes) => {
            let hex: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
            Value::String(format!("0x{hex}"))
        }
        CqlValue::Date(date) => {
            let converted: Result<NaiveDate, _> = (*date).try_into();
            converted.map_or_else(
                |_| Value::String(date.0.to_string()),
                |date| Value::String(date.to_string()),
            )
        }
        CqlValue::Time(time) => {
            let converted: Result<NaiveTime, _> = (*time).try_into();
            converted.map_or_else(
                |_| Value::String(time.0.to_string()),
                |time| Value::String(time.format("%H:%M:%S%.f").to_string()),
            )
        }
        CqlValue::Timestamp(timestamp) => DateTime::<Utc>::from_timestamp_millis(timestamp.0)
            .map_or_else(
                || Value::String(timestamp.0.to_string()),
                |moment| Value::String(moment.format("%Y-%m-%d %H:%M:%S%.3f").to_string()),
            ),
        CqlValue::Duration(duration) => Value::String(format_duration(*duration)),
        CqlValue::List(items) | CqlValue::Set(items) | CqlValue::Vector(items) => {
            Value::Array(items.iter().map(|item| to_json(Some(item))).collect())
        }
        CqlValue::Tuple(items) => {
            Value::Array(items.iter().map(|item| to_json(item.as_ref())).collect())
        }
        CqlValue::Map(entries) => Value::Object(
            entries
                .iter()
                .map(|(key, value)| (map_key(key), to_json(Some(value))))
                .collect(),
        ),
        CqlValue::UserDefinedType { fields, .. } => Value::Object(
            fields
                .iter()
                .map(|(name, value)| (name.clone(), to_json(value.as_ref())))
                .collect(),
        ),
        CqlValue::Empty => Value::String(String::new()),
        _ => Value::String("‹não suportado›".to_string()),
    }
}

fn invalid(text: &str, expected: &str) -> AppError {
    AppError::InvalidInput(format!("Valor \"{text}\" inválido para o tipo {expected}."))
}

fn parse<T: FromStr>(text: &str, expected: &str) -> Result<T, AppError> {
    text.trim().parse().map_err(|_| invalid(text, expected))
}

fn parse_blob(text: &str) -> Result<Vec<u8>, AppError> {
    let hex = text.trim().strip_prefix("0x").unwrap_or(text.trim());
    let is_hex = hex.len().is_multiple_of(2) && hex.chars().all(|c| c.is_ascii_hexdigit());

    if !is_hex {
        return Err(invalid(text, "blob (use 0x...)"));
    }

    (0..hex.len())
        .step_by(2)
        .map(|start| {
            u8::from_str_radix(&hex[start..start + 2], 16).map_err(|_| invalid(text, "blob"))
        })
        .collect()
}

fn parse_timestamp(text: &str) -> Result<i64, AppError> {
    let trimmed = text.trim();

    if let Ok(moment) = DateTime::parse_from_rfc3339(trimmed) {
        return Ok(moment.timestamp_millis());
    }

    let naive = NaiveDateTime::parse_from_str(trimmed, "%Y-%m-%d %H:%M:%S%.f")
        .ok()
        .or_else(|| NaiveDateTime::parse_from_str(trimmed, "%Y-%m-%dT%H:%M:%S%.f").ok())
        .or_else(|| {
            NaiveDate::parse_from_str(trimmed, "%Y-%m-%d")
                .ok()
                .and_then(|date| date.and_hms_opt(0, 0, 0))
        });

    naive
        .map(|moment| moment.and_utc().timestamp_millis())
        .ok_or_else(|| invalid(text, "timestamp (AAAA-MM-DD HH:MM:SS, em UTC)"))
}

fn parse_duration(text: &str) -> Result<CqlDuration, AppError> {
    let failure = || invalid(text, "duration (ex.: 1mo2d3h)");
    let trimmed = text.trim();
    let is_negative = trimmed.starts_with('-');
    let mut rest = trimmed.trim_start_matches('-');
    let mut months: i64 = 0;
    let mut days: i64 = 0;
    let mut nanoseconds: i64 = 0;

    if rest.is_empty() {
        return Err(failure());
    }

    while !rest.is_empty() {
        let digits_end = rest
            .find(|c: char| !c.is_ascii_digit())
            .ok_or_else(failure)?;
        let amount: i64 = rest[..digits_end].parse().map_err(|_| failure())?;
        let after_digits = &rest[digits_end..];
        let unit_end = after_digits
            .find(|c: char| c.is_ascii_digit())
            .unwrap_or(after_digits.len());
        let unit = after_digits[..unit_end].to_ascii_lowercase();
        rest = &after_digits[unit_end..];

        let (total, factor) = match unit.as_str() {
            "y" => (&mut months, 12),
            "mo" => (&mut months, 1),
            "w" => (&mut days, 7),
            "d" => (&mut days, 1),
            other => {
                let factor = DURATION_NANO_UNITS
                    .iter()
                    .find(|(name, _)| *name == other)
                    .map(|(_, factor)| *factor)
                    .ok_or_else(failure)?;
                (&mut nanoseconds, factor)
            }
        };

        *total = amount
            .checked_mul(factor)
            .and_then(|value| total.checked_add(value))
            .ok_or_else(failure)?;
    }

    let sign = if is_negative { -1 } else { 1 };

    Ok(CqlDuration {
        months: i32::try_from(months * sign).map_err(|_| failure())?,
        days: i32::try_from(days * sign).map_err(|_| failure())?,
        nanoseconds: nanoseconds * sign,
    })
}

fn parse_native(native: &NativeType, text: &str) -> Result<CqlValue, AppError> {
    let value = match native {
        NativeType::Ascii => CqlValue::Ascii(text.to_string()),
        NativeType::Text => CqlValue::Text(text.to_string()),
        NativeType::Boolean => match text.trim().to_ascii_lowercase().as_str() {
            "true" | "t" | "1" => CqlValue::Boolean(true),
            "false" | "f" | "0" => CqlValue::Boolean(false),
            _ => return Err(invalid(text, "boolean")),
        },
        NativeType::TinyInt => CqlValue::TinyInt(parse(text, "tinyint")?),
        NativeType::SmallInt => CqlValue::SmallInt(parse(text, "smallint")?),
        NativeType::Int => CqlValue::Int(parse(text, "int")?),
        NativeType::BigInt => CqlValue::BigInt(parse(text, "bigint")?),
        NativeType::Counter => CqlValue::Counter(Counter(parse(text, "counter")?)),
        NativeType::Float => CqlValue::Float(parse(text, "float")?),
        NativeType::Double => CqlValue::Double(parse(text, "double")?),
        NativeType::Decimal => {
            let decimal: BigDecimal = parse(text, "decimal")?;
            CqlValue::Decimal(CqlDecimal::try_from(decimal).map_err(|_| invalid(text, "decimal"))?)
        }
        NativeType::Varint => CqlValue::Varint(parse::<BigInt>(text, "varint")?.into()),
        NativeType::Uuid => CqlValue::Uuid(parse(text, "uuid")?),
        NativeType::Timeuuid => CqlValue::Timeuuid(parse::<Uuid>(text, "timeuuid")?.into()),
        NativeType::Inet => CqlValue::Inet(parse::<IpAddr>(text, "inet")?),
        NativeType::Blob => CqlValue::Blob(parse_blob(text)?),
        NativeType::Date => CqlValue::Date(CqlDate::from(parse::<NaiveDate>(text, "date")?)),
        NativeType::Time => {
            let time = parse::<NaiveTime>(text, "time")?;
            CqlValue::Time(CqlTime::try_from(time).map_err(|_| invalid(text, "time"))?)
        }
        NativeType::Timestamp => CqlValue::Timestamp(CqlTimestamp(parse_timestamp(text)?)),
        NativeType::Duration => CqlValue::Duration(parse_duration(text)?),
        _ => return Err(unsupported_type(&ColumnType::Native(native.clone()))),
    };

    Ok(value)
}

fn unsupported_type(column_type: &ColumnType) -> AppError {
    AppError::InvalidInput(format!(
        "O tipo {} não pode ser editado aqui.",
        type_name(column_type)
    ))
}

fn from_json_list(item_type: &ColumnType, json: &Value) -> Result<Vec<CqlValue>, AppError> {
    let items = json
        .as_array()
        .ok_or_else(|| invalid(&json.to_string(), "lista JSON, como [1, 2]"))?;

    items
        .iter()
        .map(|item| from_json(item_type, item))
        .collect()
}

fn from_optional_json(
    column_type: &ColumnType,
    json: &Value,
) -> Result<Option<CqlValue>, AppError> {
    if json.is_null() {
        return Ok(None);
    }

    from_json(column_type, json).map(Some)
}

fn from_json(column_type: &ColumnType, json: &Value) -> Result<CqlValue, AppError> {
    let as_object = || {
        json.as_object()
            .ok_or_else(|| invalid(&json.to_string(), "objeto JSON, como {\"a\": 1}"))
    };

    match column_type {
        ColumnType::Native(native) => match json {
            Value::String(text) => parse_native(native, text),
            Value::Null => Err(invalid("null", &type_name(column_type))),
            other => parse_native(native, &other.to_string()),
        },
        ColumnType::Collection { typ, .. } => match typ {
            CollectionType::List(item) => Ok(CqlValue::List(from_json_list(item, json)?)),
            CollectionType::Set(item) => Ok(CqlValue::Set(from_json_list(item, json)?)),
            CollectionType::Map(key_type, value_type) => {
                let entries = as_object()?
                    .iter()
                    .map(|(key, value)| {
                        let key = from_json(key_type, &Value::String(key.clone()))?;
                        Ok((key, from_json(value_type, value)?))
                    })
                    .collect::<Result<Vec<_>, AppError>>()?;

                Ok(CqlValue::Map(entries))
            }
            _ => Err(unsupported_type(column_type)),
        },
        ColumnType::Vector { typ, .. } => Ok(CqlValue::Vector(from_json_list(typ, json)?)),
        ColumnType::Tuple(types) => {
            let items = json
                .as_array()
                .filter(|items| items.len() == types.len())
                .ok_or_else(|| invalid(&json.to_string(), &type_name(column_type)))?;
            let values = types
                .iter()
                .zip(items)
                .map(|(item_type, item)| from_optional_json(item_type, item))
                .collect::<Result<Vec<_>, _>>()?;

            Ok(CqlValue::Tuple(values))
        }
        ColumnType::UserDefinedType { definition, .. } => {
            let object: &Map<String, Value> = as_object()?;
            let has_unknown_field = object
                .keys()
                .any(|key| !definition.field_types.iter().any(|(name, _)| name == key));

            if has_unknown_field {
                return Err(invalid(&json.to_string(), &definition.name));
            }

            let fields = definition
                .field_types
                .iter()
                .map(|(name, field_type)| {
                    let value = object.get(name.as_ref()).unwrap_or(&Value::Null);
                    Ok((name.to_string(), from_optional_json(field_type, value)?))
                })
                .collect::<Result<Vec<_>, AppError>>()?;

            Ok(CqlValue::UserDefinedType {
                keyspace: definition.keyspace.to_string(),
                name: definition.name.to_string(),
                fields,
            })
        }
        _ => Err(unsupported_type(column_type)),
    }
}

pub fn from_text(column_type: &ColumnType, text: &str) -> Result<CqlValue, AppError> {
    if let ColumnType::Native(native) = column_type {
        return parse_native(native, text);
    }

    let json: Value = serde_json::from_str(text)
        .map_err(|_| invalid(text, &format!("{} (em JSON)", type_name(column_type))))?;

    from_json(column_type, &json)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn native(native_type: NativeType) -> ColumnType<'static> {
        ColumnType::Native(native_type)
    }

    fn round_trip(column_type: ColumnType<'static>, text: &str) -> Value {
        to_json(Some(&from_text(&column_type, text).unwrap()))
    }

    #[test]
    fn keeps_scalar_values_through_a_round_trip() {
        let cases = [
            (NativeType::Decimal, "12.50"),
            (NativeType::Varint, "123456789012345678901234567890"),
            (NativeType::Date, "2026-12-07"),
            (NativeType::Time, "13:45:10.123456789"),
            (NativeType::Timestamp, "2026-12-07 13:45:10.123"),
            (NativeType::Blob, "0x0102ff"),
            (NativeType::Inet, "10.0.0.1"),
            (NativeType::Duration, "14mo3d5000000000ns"),
            (NativeType::Uuid, "550e8400-e29b-41d4-a716-446655440000"),
        ];

        for (native_type, text) in cases {
            assert_eq!(round_trip(native(native_type), text), json!(text));
        }
    }

    #[test]
    fn sends_unsafe_integers_as_text() {
        let big = native(NativeType::BigInt);

        assert_eq!(round_trip(big.clone(), "42"), json!(42));
        assert_eq!(
            round_trip(big, "9223372036854775807"),
            json!("9223372036854775807")
        );
    }

    #[test]
    fn parses_duration_units() {
        assert_eq!(
            parse_duration("-1y2mo1w3d1h").unwrap(),
            CqlDuration {
                months: -14,
                days: -10,
                nanoseconds: -3_600 * NANOS_PER_SECOND,
            }
        );
        assert!(parse_duration("soon").is_err());
    }

    #[test]
    fn parses_collections_from_json() {
        let list = ColumnType::Collection {
            frozen: false,
            typ: CollectionType::List(Box::new(native(NativeType::Int))),
        };
        let map = ColumnType::Collection {
            frozen: false,
            typ: CollectionType::Map(
                Box::new(native(NativeType::Int)),
                Box::new(native(NativeType::Text)),
            ),
        };

        assert_eq!(round_trip(list.clone(), "[1, 2]"), json!([1, 2]));
        assert_eq!(round_trip(map, r#"{"7": "a"}"#), json!({"7": "a"}));
        assert!(from_text(&list, "1, 2").is_err());
    }

    #[test]
    fn rejects_values_of_the_wrong_type() {
        assert!(from_text(&native(NativeType::Int), "abc").is_err());
        assert!(from_text(&native(NativeType::Blob), "0xzz").is_err());
        assert!(from_text(&native(NativeType::Boolean), "talvez").is_err());
    }
}
