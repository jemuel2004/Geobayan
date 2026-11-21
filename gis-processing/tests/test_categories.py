from geobayan_etl.categories import load_rules
from geobayan_etl.extract.osm_common import osm_address, osm_record, osm_status


def test_rules_match_common_tags():
    rules = load_rules()
    assert rules.match({"amenity": "hospital"}) == "hospital"
    assert rules.match({"amenity": "clinic"}) == "health_center"
    assert rules.match({"healthcare": "centre"}) == "health_center"
    assert rules.match({"amenity": "townhall"}) == "government_office"
    assert rules.match({"emergency": "assembly_point"}) == "evacuation_center"
    assert rules.match({"amenity": "cafe"}) is None


def test_first_category_wins():
    rules = load_rules()
    # A hospital that is also tagged as a clinic stays a hospital.
    assert rules.match({"amenity": "hospital", "healthcare": "clinic"}) == "hospital"


def test_every_category_has_rules():
    rules = load_rules()
    for category in rules.categories():
        assert rules.rules_for(category)


def test_osm_record_shape():
    rules = load_rules()
    rec = osm_record("node", 42, {"amenity": "school", "name": "San Isidro ES", "operator": "DepEd"}, 121.0, 14.6, rules)
    assert rec is not None
    assert rec["source_id"] == "node/42"
    assert rec["category_code"] == "school"
    assert '"operator": "DepEd"' in rec["attributes"]
    assert osm_record("node", 1, {"amenity": "cafe"}, 121.0, 14.6, rules) is None


def test_status_and_address():
    assert osm_status({"disused": "yes"}) == "non_operational"
    assert osm_status({}) == "operational"
    assert osm_address({"addr:street": "Rizal St", "addr:city": "Iloilo City"}) == "Rizal St, Iloilo City"
    assert osm_address({}) is None
