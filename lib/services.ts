export interface ServiceRule {
  label: string;
  pattern: RegExp;
}

export const COMMON_SERVICES = [
  "Oil change",
  "Oil filter",
  "Engine air filter",
  "Cabin air filter",
  "Tire rotation",
  "Tire replacement",
  "Wheel alignment",
  "Wheel balance",
  "Brake pads",
  "Brake rotors",
  "Brake fluid",
  "Brake service",
  "Battery",
  "Spark plugs",
  "Coolant service",
  "Transmission service",
  "Serpentine belt",
  "Timing belt",
  "Wiper blades",
  "State inspection",
  "Diagnostic",
  "A/C service",
  "Differential service",
  "Fuel filter",
  "Power steering service",
  "Exhaust",
  "Shocks / struts",
] as const;

export const SERVICE_RULES: ServiceRule[] = [
  { label: "Cabin air filter", pattern: /cabin\s+(?:air\s+)?filters?/gi },
  { label: "Engine air filter", pattern: /engine\s+air\s+filters?/gi },
  { label: "Engine air filter", pattern: /(?<!cabin\s)(?<!engine\s)air\s+filters?/gi },
  { label: "Oil change", pattern: /oil\s*(?:&|and|\+)\s*filters?(?:\s+change)?/gi },
  { label: "Oil change", pattern: /\boil\s+change\b/gi },
  { label: "Oil change", pattern: /\b(?:lube|lof)\b/gi },
  { label: "Oil filter", pattern: /\boil\s+filters?\b/gi },
  { label: "Brake fluid", pattern: /\bbrake\s+fluids?\b/gi },
  { label: "Brake pads", pattern: /\bbrake\s+pads?\b/gi },
  { label: "Brake rotors", pattern: /\b(?:brake\s+)?rotors?\b/gi },
  { label: "Brake service", pattern: /\bbrakes?\b/gi },
  { label: "Tire rotation", pattern: /\btire\s+rotations?\b|\brotate\s+tires?\b/gi },
  { label: "Tire replacement", pattern: /\b(?:new|replacement)\s+tires?\b|\btires?\s+replaced\b|\btire\s+replacement\b|\b\d+\s+new\s+tires?\b/gi },
  { label: "Wheel alignment", pattern: /\b(?:wheel\s+)?alignments?\b/gi },
  { label: "Wheel balance", pattern: /\bwheel\s+balance(?:d)?\b|\bbalance\s+tires?\b|\btire\s+balance\b/gi },
  { label: "Spark plugs", pattern: /\bspark\s+plugs?\b/gi },
  { label: "Battery", pattern: /\bbatter(?:y|ies)\b/gi },
  { label: "Coolant service", pattern: /\bcoolant\b|\bantifreeze\b/gi },
  { label: "Transmission service", pattern: /\btransmission\b|\btrans\s+fluid\b/gi },
  { label: "Serpentine belt", pattern: /\bserpentine\s+belts?\b/gi },
  { label: "Timing belt", pattern: /\btiming\s+belts?\b/gi },
  { label: "Wiper blades", pattern: /\bwiper\s+blades?\b|\bwindshield\s+wipers?\b/gi },
  { label: "State inspection", pattern: /\b(?:state|safety)\s+inspections?\b/gi },
  { label: "Inspection", pattern: /\binspections?\b/gi },
  { label: "Diagnostic", pattern: /\bdiagnos(?:tic|tics|is)\b/gi },
  { label: "A/C service", pattern: /\b(?:a\/c|air\s+conditioning)\b/gi },
  { label: "Differential service", pattern: /\bdifferential\b|\bdiff\s+fluid\b/gi },
  { label: "Fuel filter", pattern: /\bfuel\s+filters?\b/gi },
  { label: "Power steering service", pattern: /\bpower\s+steering\b/gi },
  { label: "Exhaust", pattern: /\bexhaust\b|\bmuffler\b/gi },
  { label: "Shocks / struts", pattern: /\bshocks?\b|\bstruts?\b/gi },
];

export function stripIgnoredServicePhrases(line: string): string {
  return line
    .replace(/multi[\s-]*point\s+inspections?/gi, " ")
    .replace(/\bmpi\b/gi, " ");
}
