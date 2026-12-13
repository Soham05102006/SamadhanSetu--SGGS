const CONCEPT_LEXICON: Record<string, string[]> = {
  water_pipe_leak: [
    "pipeline", "pipe", "leak", "leaking", "leakage", "burst pipe", "flowing onto",
    "पाईप", "पाइप", "पाईपलाईन", "पाइपलाइन", "गळती", "गळत", "रिसाव", "पाणी वाया", "पानी बह",
  ],
  water_supply_irregular: [
    "irregular water", "low pressure", "water supply", "morning supply", "tap water",
    "पाणीपुरवठा", "पाणी येत नाही", "पानी नहीं", "कम दबाव", "अनियमित पानी",
  ],
  water_quality: [
    "unusual smell", "unusual colour", "dirty water", "water quality", "contaminated",
    "दुर्गंध", "वास", "गंदा पानी", "दूषित पाणी", "रंग",
  ],
  road_pothole: [
    "pothole", "potholes", "damaged road", "road surface", "approach road", "swerving",
    "खड्डा", "खड्डे", "रस्ता", "रस्त्यावर", "सड़क", "गड्ढा", "गड्ढे",
  ],
  footpath_damage: [
    "footpath", "sidewalk", "tiles", "pedestrians", "फुटपाथ", "पायवाट",
  ],
  drain_blocked: [
    "drain", "drainage", "blocked drain", "stagnating", "overflowing", "stagnant",
    "नाली", "नाला", "गटार", "तुंबलेली", "जलजमाव", "पानी भर", "पाणी साचले",
  ],
  waste_collection: [
    "waste collection", "garbage", "missed waste", "open dumping", "litter",
    "कचरा", "कूड़ा", "कचरा गाडी", "कचरा गाड़ी",
  ],
  streetlight_out: [
    "streetlight", "streetlights", "street light", "switched off", "not working",
    "पथदिवे", "स्ट्रीट लाइट", "बत्ती", "बंद",
  ],
  exposed_wire_hazard: [
    "exposed wire", "hanging", "electrical cable", "electrical hazard", "live wire",
    "वीज तार", "बिजली का तार", "करंट", "लटक",
  ],
  public_toilet_sanitation: [
    "public toilet", "sanitation", "washroom", "cleaned regularly", "शौचालय", "स्वच्छता",
  ],
  flood_storm: [
    "flood", "flooding", "storm", "waterlogging", "heavy rain", "पूर", "बाढ़", "वादळ", "तूफान",
  ],
  school_infra: [
    "school", "classroom", "school washroom", "शाळा", "स्कूल", "विद्यालय",
  ],
  ration_pds: [
    "ration", "ration shop", "pds", "रेशन", "राशन",
  ],
  bus_transport: [
    "bus shelter", "bus stop", "public transport", "बस", "स्थानक", "स्टॉप",
  ],
  canal_irrigation: [
    "canal", "irrigation", "minor canal", "कालवा", "सिंचन", "सिंचाई", "नहर",
  ],
  women_safety: [
    "women safety", "women-safety", "harassment", "महिला सुरक्षा", "छेडछाड", "उत्पीड़न",
  ],
  child_safety: [
    "child safety", "child-safety", "child protection", "बाल सुरक्षा", "बाल संरक्षण",
  ],
  public_safety_threat: [
    "public safety", "safety threat", "safety concern", "धमकी", "सुरक्षा धोका", "खतरा",
  ],
};

export function extractCivicConcepts(text: string): string[] {
  const lower = text.toLowerCase();
  const matched: string[] = [];
  for (const [concept, terms] of Object.entries(CONCEPT_LEXICON)) {
    if (terms.some((term) => lower.includes(term.toLowerCase()))) {
      matched.push(concept);
    }
  }
  return matched;
}

export function computeCrossLanguageSimilarity(
  textA: string,
  textB: string
): { score: number; sharedConcepts: string[] } {
  const conceptsA = extractCivicConcepts(textA);
  const conceptsB = extractCivicConcepts(textB);
  if (conceptsA.length > 0 && conceptsB.length > 0) {
    const setB = new Set(conceptsB);
    const shared = conceptsA.filter((c) => setB.has(c));
    const unionCount = new Set([...conceptsA, ...conceptsB]).size;
    return {
      score: Number((shared.length / unionCount).toFixed(2)),
      sharedConcepts: shared,
    };
  }
  return { score: 0, sharedConcepts: [] };
}

