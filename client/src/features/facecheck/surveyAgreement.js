import { PSS_BANDS, WHO_BANDS } from "@/utils/checkinResult";

// Whether a face reading pulls the opposite way from the questionnaire it followed, so the result can
// say "these two don't match, and that's okay". Same cut-offs as the words on the check-in result.
// Only the clear ends count: a middle score never disagrees with anything.
//   kind        "pss" | "who"
//   comparison  compareToUsual's kind: "more-tense" | "usual" | "more-relaxed" | "learning"
const strainOf = (kind, score) => {
  if (kind === "pss") {
    if (score <= PSS_BANDS.calmMax) return "low";
    return score >= PSS_BANDS.highMin ? "high" : null;
  }
  if (score >= WHO_BANDS.okayMin) return "low";
  return score <= WHO_BANDS.lowMax ? "high" : null;
};

export function disagreesWithSurvey(kind, score, comparison) {
  const strain = strainOf(kind, score);
  return (strain === "low" && comparison === "more-tense") || (strain === "high" && comparison === "more-relaxed");
}
