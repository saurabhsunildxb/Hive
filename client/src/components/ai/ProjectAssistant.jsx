
import React, { useEffect, useRef, useState } from 'react';
import api from '../../services/api';

export default function ProjectAssistant({ projectId, projectName }) {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: `Hi! I'm your AI project assistant for ${projectName}. Ask me about tasks, progress, priorities, deadlines or team discussions.`,
      sources: [],
    },
  ]);
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const prompt = question.trim();
    if (!prompt || sending) return;

    setQuestion('');
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: prompt, sources: [] },
    ]);
    setSending(true);

    try {
      const response = await api.post(
        `/projects/${projectId}/ai/assistant`,
        { question: prompt }
      );

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: response.data?.answer || 'I could not generate an answer.',
          sources: response.data?.sources || [],
        },
      ]);
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: error.message || 'Something went wrong. Please try again.',
          sources: [],
          error: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-indigo-50 to-white px-5 py-4">
        <div>
          <h2 className="font-bold text-slate-900">✨ Project Assistant</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Answers grounded in this project's tasks and discussions
          </p>
        </div>
        <span className="rounded-full border border-indigo-100 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700">
          RAG enabled
        </span>
      </div>

      <div className="max-h-[430px] min-h-[220px] space-y-4 overflow-y-auto bg-slate-50/60 p-4 sm:p-5">
        {messages.map((message, index) => (
          <div
            key={`${index}-${message.role}`}
            className={`flex ${
              message.role === 'user' ? 'justify-end' : 'justify-start'
            }`}
          >
            <div
              className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[80%] ${
                message.role === 'user'
                  ? 'rounded-br-md bg-indigo-600 text-white'
                  : message.error
                    ? 'rounded-bl-md border border-red-200 bg-red-50 text-red-700'
                    : 'rounded-bl-md border border-slate-200 bg-white text-slate-700 shadow-sm'
              }`}
            >
              <p className="whitespace-pre-wrap">{message.content}</p>

              {message.sources?.length > 0 && (
                <details className="mt-3 border-t border-slate-200/80 pt-2">
                  <summary className="cursor-pointer select-none text-xs font-semibold text-slate-400 transition hover:text-indigo-600">
                    View sources ({message.sources.length})
                  </summary>

                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {message.sources.map((source, sourceIndex) => (
                      <span
                        key={`${source.type}-${source.id || sourceIndex}`}
                        className="rounded-md bg-indigo-50 px-2 py-1 text-[10px] font-semibold text-indigo-700"
                      >
                        {source.type} {sourceIndex + 1}
                      </span>
                    ))}
                  </div>
                </details>
              )}
            </div>
          </div>
        ))}

        {sending && (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-bl-md border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500 shadow-sm">
              Searching project knowledge...
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-end gap-2 border-t border-slate-100 bg-white p-3 sm:p-4"
      >
        <textarea
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              handleSubmit(event);
            }
          }}
          rows={1}
          maxLength={1500}
          placeholder="Ask about project progress, tasks, blockers..."
          className="max-h-28 min-h-11 flex-1 resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
          disabled={sending}
        />

        <button
          type="submit"
          disabled={sending || !question.trim()}
          className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {sending ? '...' : 'Ask'}
        </button>
      </form>
    </section>
  );
}
