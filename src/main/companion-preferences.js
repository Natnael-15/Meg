// Only durable preferences belong here. A window grant, quiet time and
// conversation context never survive a companion session.
function preferences(input = {}) {
  return {
    enabled: input.enabled === true,
    setupComplete: input.setupComplete === true,
    kind: ['fox', 'bird', 'sprout', 'spider'].includes(input.kind) ? input.kind : 'fox',
    roam: input.roam !== false,
    chime: input.chime !== false,
    // In 3.1 a true boolean meant "ask every time".
    lookup: input.lookup === true || input.lookup === 'ask' ? 'ask' : input.lookup === 'auto' ? 'auto' : 'off',
    period: [0, 45, 90, 180].includes(input.period) ? input.period : 90,
  };
}

const providers = {
  game: 'Steam or Wikipedia',
  show: 'Apple or Wikipedia',
  music: 'Apple or Wikipedia',
  general: 'Wikipedia',
};

// Automatic mode authorizes verified public media titles. The scene layer
// checks the topic against the user's words or selected window title first.
function permission(mode, kind, requested) {
  if (!Object.hasOwn(providers, kind)) return 'off';
  if (mode === 'ask') return 'ask';
  if (mode !== 'auto') return 'off';
  if (kind === 'general') return requested ? 'ask' : 'off';
  return 'allow';
}
module.exports = { preferences, providers, permission };
