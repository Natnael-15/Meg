const { observe, chat, privateWindow } = require('./scene');
const { localModel } = require('./scene-transport');
const { permission } = require('./companion-preferences');

const { wantsSpace } = require('./dialogue');
const quietDuration = 30 * 60 * 1000;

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
  talk = chat,
}) {
  let paused = false,
    stopped = false,
    previous,
    task,
    timer;
  const history = [];
  let quietUntil = 0,
    quietTimer,
    unanswered = 0;
  const recentTopics = new Map();
  function quiet(value) {
    if (stopped) return;
    clearTimeout(quietTimer);
    if (value && task?.proactive) task.abort();
    quietUntil = value ? Date.now() + quietDuration : 0;
    unanswered = 0;
    update({ quietUntil });
    if (value) quietTimer = setTimeout(() => quiet(false), quietDuration);
    schedule();
  }
  function schedule(delay) {
    clearTimeout(timer);
    if (stopped || paused || quietUntil || !target || options.period === 0) return;
    timer = setTimeout(
      () => {
        if (!idle()) return schedule(20000);
        run('', true);
      },
      // Slow down when a couple of remarks went unanswered. This also
      // saves captures and model work during long games and videos.
      delay ?? options.period * 1000 * (unanswered < 2 ? 1 : unanswered === 2 ? 3 : 8),
    );
  }
  function stop() {
    stopped = true;
    clearTimeout(quietTimer);
    recentTopics.clear();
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
      recentTopics.clear();
      unanswered = 0;
    }
    update({ watching: !!target && !paused });
    schedule(3500);
  }
  async function run(question = '', auto = false) {
    if (stopped || task) return;
    if (auto && (!target || paused || quietUntil || !options.period)) return;
    const space = !!question && wantsSpace(question);
    if (space) quiet(true);
    if (!auto) unanswered = 0;
    const watching = target && !paused && !space;
    if (!watching && !question) return;
    const controller = new AbortController();
    const { signal } = controller;
    task = controller;
    task.proactive = auto;
    let consulted, revoked;
    const context = {
      config,
      signal,
      history: [...history],
      question,
      auto,
      lookup: !space && ['auto', 'ask'].includes(options.lookup),
      automatic: options.lookup === 'auto',
      approveTopic: async (topic, kind = 'general') => {
        if (signal.aborted || space || stopped || (auto && (!idle() || quietUntil))) return false;
        const policy = permission(options.lookup, kind, !!question);
        if (policy === 'off') return false;
        const key = kind + '/' + topic.toLowerCase();
        const now = Date.now();
        if (auto && now - (recentTopics.get(key) ?? -Infinity) < 10 * 60 * 1000) return false;
        recentTopics.set(key, now);
        if (recentTopics.size > 32) recentTopics.delete(recentTopics.keys().next().value);
        const ok = policy === 'allow' || (await approveTopic(topic, kind));
        if (!ok || signal.aborted) return false;
        // The tab may have changed while the model was thinking or while
        // the user was reading the approval prompt.
        if (watching) {
          try {
            await verify(target, enumerate);
          } catch (error) {
            revoked = error;
            return false;
          }
          if (signal.aborted) return false;
        }
        consulted = { topic, kind };
        return true;
      },
    };
    clearTimeout(timer);
    update({ thinking: true });
    let jpeg;
    try {
      if (!eligible(config)) throw new Error('Choose a local model in Meg to chat here.');
      let result;
      if (watching) {
        if (privateWindow(target.name)) {
          throw Object.assign(new Error('Sharing ended because this looks like a private window.'), {
            code: 'TARGET_CHANGED',
          });
        }
        await verify(target, enumerate);
        signal.throwIfAborted();
        jpeg = await capture(target.id, signal);
        signal.throwIfAborted();
        await verify(target, enumerate);
        signal.throwIfAborted();
        const thumb = preview(jpeg);
        if (auto && sameScene(previous, thumb)) return;
        previous = thumb;
        result = await vision({ ...context, jpeg, title: target.name });
        if (revoked) throw revoked;
        if (!signal.aborted && result.text) await verify(target, enumerate);
      } else {
        result = await talk(context);
      }
      signal.throwIfAborted();
      if (result.text) {
        const text = result.text.trim().slice(0, 550);
        if (question) history.push({ role: 'user', content: question });
        history.push({ role: 'assistant', content: text });
        if (history.length > 8) history.splice(0, history.length - 8);
        if (auto) unanswered++;
        show({ ...result, text, consulted }, auto);
      } else if (!auto)
        show({
          notice: space
            ? 'Automatic comments are off for 30 minutes.'
            : watching
              ? 'No clear details in this frame. Try a different moment.'
              : 'No reply this time. Try asking again.',
        });
    } catch (err) {
      if (!signal.aborted) {
        if (err.code === 'TARGET_CHANGED') {
          target = null;
          previous = null;
          history.length = 0;
          recentTopics.clear();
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
  return { stop, pause, quiet, run, cancel: () => task?.abort(), isPaused: () => paused };
}
module.exports = { createObserver, eligible, sameScene, wantsSpace };
