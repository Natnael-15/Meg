const { observe } = require('./scene');
const { localModel } = require('./scene-transport');
const { respond } = require('./assistant');

function eligible(config) {
  try {
    localModel(config);
    return true;
  } catch {
    return false;
  }
}
function sameScene(a, b) {
  if (!a || !b || a.length !== b.length || !b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 4) {
    diff += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
  }
  return (diff * 4) / (3 * b.length) < 7;
}

// A title change (for example a new browser tab) revokes the selection.
// Revalidate before capture and again before handing off pixels.
async function verify(target, enumerate) {
  const sources = await enumerate();
  const item = sources.find((s) => s.id === target.id);
  if (!item || item.name !== target.name)
    throw Object.assign(new Error('The shared window changed. Choose it again in Meg.'), { code: 'TARGET_CHANGED' });
}
function createObserver({
  target,
  config,
  options,
  enumerate,
  capture,
  preview,
  update,
  show,
  approveTopic,
  idle,
  revoke = () => {},
  vision = observe,
}) {
  let paused = false,
    stopped = false,
    previous,
    task,
    timer;
  const history = [];
  function schedule(delay) {
    clearTimeout(timer);
    if (stopped || paused || !target || options.period === 0) return;
    timer = setTimeout(
      () => {
        if (!idle()) return schedule(20000);
        run('', true);
      },
      delay ?? options.period * 1000,
    );
  }
  function stop() {
    stopped = true;
    clearTimeout(timer);
    task?.abort();
    previous = null;
    history.length = 0;
  }
  function pause(value) {
    paused = value;
    if (value) {
      task?.abort();
      previous = null;
      history.length = 0;
    }
    update({ watching: !!target && !paused });
    schedule(3500);
  }
  async function run(question = '', auto = false) {
    if (stopped || task) return;
    if (auto && (!target || paused || !options.period)) return;
    const watching = target && !paused;
    if (!watching && !question) return;
    const controller = new AbortController();
    const { signal } = controller;
    task = controller;
    clearTimeout(timer);
    update({ thinking: true });
    let jpeg;
    try {
      if (!eligible(config)) throw new Error('Choose a local model in Meg to chat here.');
      let result;
      if (watching) {
        await verify(target, enumerate);
        signal.throwIfAborted();
        jpeg = await capture(target.id, signal);
        signal.throwIfAborted();
        await verify(target, enumerate);
        signal.throwIfAborted();
        const thumb = preview(jpeg);
        if (auto && sameScene(previous, thumb)) return;
        previous = thumb;
        result = await vision({
          jpeg,
          title: target.name,
          config,
          signal,
          history: [...history],
          question,
          lookup: options.lookup,
          approveTopic,
        });
      } else {
        const prompt =
          'You are Meg, a thoughtful, playful desktop friend. Keep it conversational, specific and under 55 words. You cannot see the screen right now. Never pretend you can.\n\n' +
          question;
        result = await respond({ config, signal, messages: [...history, { role: 'user', content: prompt }] });
      }
      signal.throwIfAborted();
      if (result.text) {
        const text = result.text.trim().slice(0, 550);
        if (question) history.push({ role: 'user', content: question });
        history.push({ role: 'assistant', content: text });
        if (history.length > 8) history.splice(0, history.length - 8);
        show({ ...result, text }, auto);
      } else if (!auto) show({ notice: 'No clear details in this frame. Try a different moment.' });
    } catch (err) {
      if (!signal.aborted) {
        if (err.code === 'TARGET_CHANGED') {
          target = null;
          previous = null;
          history.length = 0;
          revoke();
          update({ target: '', watching: false });
          show({ notice: err.message }, true);
        } else {
          if (watching) pause(true);
          show({ notice: err.message + (watching ? ' Observation paused.' : '') }, true);
        }
      }
    } finally {
      jpeg?.fill(0);
      task = null;
      if (!stopped) {
        update({ thinking: false });
        schedule();
      }
    }
  }
  schedule(5500);
  return { stop, pause, run, cancel: () => task?.abort(), isPaused: () => paused };
}
module.exports = { createObserver, eligible, sameScene };
