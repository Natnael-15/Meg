import React, { useState } from 'react';
import { Check, Cloud, Server, RefreshCw, Cpu, Radio } from 'lucide-react';
import { api, Modal } from './ui';

const providers = [
  { label: 'LM Studio', url: 'http://127.0.0.1:1234/v1', icon: Cpu },
  { label: 'Ollama', url: 'http://127.0.0.1:11434/v1', icon: Server },
  { label: 'Custom', url: '', icon: Cloud },
];
export function Settings({ config, localCLI, close, saved }) {
  const [choice, setChoice] = useState(providers.find((p) => p.url === config.endpoint) || providers[2]);
  const [endpoint, setEndpoint] = useState(config.endpoint);
  const [model, setModel] = useState(config.model);
  const [apiKey, setKey] = useState('');
  const [clearKey, setClear] = useState(false);
  const [models, setModels] = useState([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [checked, setChecked] = useState(false);
  const existing = config.hasKey && endpoint === config.endpoint && !clearKey;
  const params = { endpoint, apiKey, clearKey, model };
  const update = (choice) => {
    setChoice(choice);
    const next = choice.url || (!providers.slice(0, 2).some((p) => p.url === config.endpoint) ? config.endpoint : '');
    setEndpoint(next);
    setModel(next === config.endpoint ? config.model : '');
    setModels([]);
    setKey('');
    setClear(false);
    setChecked(false);
    setError('');
  };
  async function discover(start) {
    setBusy(start ? 'Starting LM Studio…' : 'Looking for models…');
    setError('');
    setChecked(false);
    try {
      if (start) await api.startLocal();
      const ids = await api.models(params);
      setModels(ids);
      if (!ids.length) throw new Error('No chat models found. Load a model on your server, then refresh.');
      setChecked(true);
      if (!ids.includes(model)) setModel(ids[0]);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  }
  async function save(offline = false) {
    setError('');
    setBusy('Saving…');
    try {
      saved(await api.configure(offline ? { endpoint: config.endpoint, model: '', clearKey: true } : params));
      close();
    } catch (e) {
      setBusy('');
      setError(e.message);
    }
  }
  return (
    <Modal label="Model settings" close={close} className="settings">
      <p>
        Connect a chat model for answers and suggested edits. Search, project briefs and handoffs always run on your
        computer.
      </p>
      <div className="providers">
        {providers.map((p) => (
          <button key={p.label} className={choice === p ? 'selected' : ''} onClick={() => update(p)} disabled={!!busy}>
            <p.icon />
            {p.label}
          </button>
        ))}
      </div>
      <label>
        Server address
        <input
          value={endpoint}
          disabled={!!busy || !!choice.url}
          placeholder="https://your-provider.com/v1"
          onChange={(e) => {
            setEndpoint(e.target.value);
            setModels([]);
            setChecked(false);
            setKey('');
          }}
        />
      </label>
      <label>
        API key{' '}
        {existing && (
          <button className="link" onClick={() => setClear(true)}>
            Remove saved key
          </button>
        )}
        <input
          disabled={!!busy}
          type="password"
          placeholder={
            existing ? 'Key configured' : choice.url ? 'Optional for local models' : 'Required for remote servers'
          }
          value={apiKey}
          autoComplete="off"
          onChange={(e) => {
            setKey(e.target.value);
            setChecked(false);
          }}
        />
      </label>
      <div className="form-row">
        <label>
          Chat model
          <input
            list="models"
            disabled={!!busy}
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="Find models or enter an ID"
          />
          <datalist id="models">
            {models.map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>
        </label>
        <button className="secondary" disabled={!!busy || !endpoint} onClick={() => discover(false)}>
          <RefreshCw />
          Find models
        </button>
      </div>
      {!!models.length && (
        <div className="model-list">
          {models.map((id) => (
            <button className={model === id ? 'active' : ''} key={id} onClick={() => setModel(id)}>
              {model === id && <Check />}
              {id}
            </button>
          ))}
        </div>
      )}
      <div className="feedback" role="status">
        {error ? (
          <span className="error">{error}</span>
        ) : (
          busy ||
          (checked
            ? 'Found ' + models.length + ' chat model' + (models.length > 1 ? 's' : '') + '.'
            : choice.label === 'LM Studio'
              ? 'Use LM Studio’s local server on port 1234.'
              : choice.label === 'Ollama'
                ? 'Start Ollama and load a chat model.'
                : 'Use an OpenAI-compatible server. Meg asks before sending each remote request.')
        )}
        {choice.label === 'LM Studio' && localCLI && !checked && (
          <button className="link" disabled={!!busy} onClick={() => discover(true)}>
            <Radio />
            Start local server
          </button>
        )}
      </div>
      <footer>
        <button
          className="plain"
          disabled={!!busy}
          title="Disconnect and clear the saved key"
          onClick={() => save(true)}
        >
          Use offline only
        </button>
        <button className="primary" disabled={!!busy || !endpoint || !model.trim()} onClick={() => save()}>
          Save model
        </button>
      </footer>
    </Modal>
  );
}
