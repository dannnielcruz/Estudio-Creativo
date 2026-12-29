//! Contrato de comandos para agentes (ADR 0075): Rust lee el JSON Schema que genera
//! `packages/commands` y tiene que aceptar y rechazar los mismos casos que TypeScript.

use serde_json::Value;

const REQUEST: &str = include_str!("../../../../packages/commands/schema/request.schema.json");
const CASES: &str = include_str!("../../../../packages/commands/fixtures/requests.json");

#[test]
fn rust_y_typescript_aceptan_lo_mismo() {
    let schema: Value = serde_json::from_str(REQUEST).expect("el esquema es JSON");
    let validator = jsonschema::validator_for(&schema).expect("el esquema compila");
    let cases: Vec<Value> = serde_json::from_str(CASES).expect("los casos son JSON");
    assert!(!cases.is_empty());
    for case in cases {
        let mut request = case["request"].clone();
        if let Some(n) = case["repeatCommands"].as_u64() {
            let first = request["commands"][0].clone();
            request["commands"] = vec![first; n as usize].into();
        }
        assert_eq!(validator.is_valid(&request), case["valid"].as_bool().unwrap(), "caso «{}»", case["name"]);
    }
}
