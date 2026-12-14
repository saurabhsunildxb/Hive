
import React, { useState } from 'react';
import api from '../../services/api';
import Button from '../ui/Button';

export default function AITaskGeneratorModal({
  isOpen,
  onClose,
  projectId,
  onCreated,
}) {
  const [requirements, setRequirements] = useState('');
  const [tasks, setTasks] = useState([]);
  const [selected, setSelected] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [generated, setGenerated] = useState(false);

  if (!isOpen) return null;

  const generateTasks = async () => {
    if (!requirements.trim()) {
      setError('Enter your project requirements first.');
      return;
    }

    setGenerating(true);
    setError('');
    setTasks([]);
    setSelected([]);
    setGenerated(false);

    try {
      const response = await api.post(
        `/projects/${projectId}/ai/generate-tasks`,
        { requirements }
      );

      const generatedTasks = response.data?.tasks || [];

      if (!response.success || !generatedTasks.length) {
        throw new Error('No tasks were generated.');
      }

      setTasks(generatedTasks);
      setSelected(generatedTasks.map((_, index) => index));
      setGenerated(true);
    } catch (err) {
      setError(err.message || 'Failed to generate tasks.');
    } finally {
      setGenerating(false);
    }
  };

  const updateTask = (index, field, value) => {
    setTasks(prev =>
      prev.map((task, i) =>
        i === index ? { ...task, [field]: value } : task
      )
    );
  };

  const toggleTask = (index) => {
    setSelected(prev =>
      prev.includes(index)
        ? prev.filter(i => i !== index)
        : [...prev, index]
    );
  };

  const createTasks = async () => {
    const approvedTasks = tasks.filter((_, index) =>
      selected.includes(index)
    );

    if (!approvedTasks.length) {
      setError('Select at least one task.');
      return;
    }

    setCreating(true);
    setError('');

    let createdCount = 0;

    try {
      for (const task of approvedTasks) {
        const response = await api.post(`/projects/${projectId}/tasks`, {
          title: task.title,
          description: task.description,
          priority: task.priority,
          status: 'TODO',
        });

        if (!response.success || !response.data?.task) {
          throw new Error('A task could not be created.');
        }

        onCreated(response.data.task);
        createdCount++;
      }

      onClose();
    } catch (err) {
      setError(
        `${createdCount} tasks created. ${err.message || 'Some tasks failed.'}`
      );
    } finally {
      setCreating(false);
    }
  };

  const resetModal = () => {
    setRequirements('');
    setTasks([]);
    setSelected([]);
    setError('');
    setGenerated(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              AI Task Generator
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Turn your project requirements into actionable tasks.
            </p>
          </div>
          <button
            onClick={resetModal}
            disabled={creating}
            className="text-slate-400 hover:text-slate-700 text-2xl"
          >
            ×
          </button>
        </div>

        <div className="p-6 space-y-5">
          {!generated && (
            <>
              <label className="block text-sm font-semibold text-slate-700">
                Project requirements
              </label>

              <textarea
                value={requirements}
                onChange={e => setRequirements(e.target.value)}
                rows={6}
                maxLength={5000}
                placeholder="Describe what needs to be built, the main features, technical requirements and expected outcomes..."
                className="w-full border border-slate-300 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />

              <p className="text-xs text-slate-400 text-right">
                {requirements.length}/5000
              </p>

              <Button
                variant="primary"
                onClick={generateTasks}
                disabled={generating}
              >
                {generating ? 'Generating...' : 'Generate Tasks with AI'}
              </Button>
            </>
          )}

          {generating && (
            <p className="text-sm text-indigo-600">
              Gemini is analysing your requirements...
            </p>
          )}

          {generated && (
            <>
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-800">
                  Generated Tasks ({tasks.length})
                </h3>
                <button
                  onClick={() => setSelected(
                    selected.length === tasks.length
                      ? []
                      : tasks.map((_, i) => i)
                  )}
                  className="text-sm text-indigo-600 font-semibold"
                >
                  {selected.length === tasks.length
                    ? 'Deselect all'
                    : 'Select all'}
                </button>
              </div>

              <div className="space-y-4">
                {tasks.map((task, index) => (
                  <div
                    key={index}
                    className={`border rounded-xl p-4 space-y-3 ${
                      selected.includes(index)
                        ? 'border-indigo-300 bg-indigo-50/40'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={selected.includes(index)}
                        onChange={() => toggleTask(index)}
                        className="mt-1 accent-indigo-600"
                      />

                      <div className="flex-1 space-y-3">
                        <input
                          value={task.title}
                          onChange={e => updateTask(
                            index,
                            'title',
                            e.target.value
                          )}
                          maxLength={200}
                          className="w-full border rounded-lg p-2 text-sm font-semibold"
                        />

                        <textarea
                          value={task.description}
                          onChange={e => updateTask(
                            index,
                            'description',
                            e.target.value
                          )}
                          rows={3}
                          className="w-full border rounded-lg p-2 text-sm"
                        />

                        <select
                          value={task.priority}
                          onChange={e => updateTask(
                            index,
                            'priority',
                            e.target.value
                          )}
                          className="border rounded-lg p-2 text-sm bg-white"
                        >
                          {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map(priority => (
                            <option key={priority} value={priority}>
                              {priority}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap justify-between items-center gap-3 pt-3">
                <button
                  onClick={() => setGenerated(false)}
                  disabled={creating}
                  className="text-sm text-slate-600 hover:text-indigo-600"
                >
                  ← Back to requirements
                </button>

                <Button
                  variant="primary"
                  onClick={createTasks}
                  disabled={creating || selected.length === 0}
                >
                  {creating
                    ? 'Creating Tasks...'
                    : `Create ${selected.length} Tasks`}
                </Button>
              </div>
            </>
          )}

          {error && (
            <p className="text-sm text-red-600 bg-red-50 rounded-lg p-3">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
