// How a reading sits against the student's own usual (compareToUsual's `kind`), in plain words.
//   title     the result screen's heading
//   headline  the one line on the Wellbeing card and the result's estimate row
//   pill      the label on the three-step scale; learning has none
export const COMPARISON_WORDS = Object.freeze({
  "more-tense": {
    title: "Your face looked a bit more tense than your usual",
    headline: "A bit more tense than your usual",
    pill: "More tense",
  },
  usual: { title: "About your usual", headline: "About your usual", pill: "About your usual" },
  "more-relaxed": {
    title: "Your face looked a bit more relaxed than your usual",
    headline: "A bit more relaxed than your usual",
    pill: "More relaxed",
  },
  learning: { title: "We are learning your usual", headline: "No comparison yet", pill: null },
});

// The three steps of the scale, from relaxed to tense.
export const SCALE_STEPS = Object.freeze(["more-relaxed", "usual", "more-tense"]);
