export function createProfiles() {
  return {
    index: 0,
    accounts: Array.from({ length: 12 }, () => ({ consent: false, readings: [] })),
  };
}

export function updateProfile(state, { type, reading, time }) {
  const { index, accounts } = state;
  const account = accounts[index];
  const updated = accounts.slice();
  if (type === "consent") {
    updated[index] = { ...account, consent: true };
  } else if (type === "delete") {
    updated[index] = { ...account, readings: account.readings.slice(0, -1) };
  } else if (reading && account.consent && account.readings.length < 2) {
    updated[index] = { ...account, readings: [...account.readings, { ...reading, createdAt: time }] };
  }
  return { accounts: updated, index: type === "next" ? (index + 1) % accounts.length : index };
}
