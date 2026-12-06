import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, Box, History, Loader2, MessageSquare, Mic, Paperclip, Plus, Square, X } from "lucide-react";
import type { Project } from "./model";
import { partLabel } from "./partLabels";
import type { ChatMessage, WorkspaceChat } from "./workspaceChatSchema";
import { maxPlannerImages, type PlannerImage } from "./plannerImages";
import { prepareWorkshopAttachment, workshopPdfPage, type WorkshopAttachment } from "./workshopImageUpload";
import type { DrawingReader } from "./drawingPreview";
import { useWorkshopDictation } from "./useWorkshopDictation";
import { browserWorkshop } from "./workshopTransport";

export function ChatMessages({ messages, answer }: { messages: readonly ChatMessage[]; answer?: ReactNode }) {
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [messages]);
  return <div ref={log} className="workshop-messages" aria-label="Conversation" aria-live="polite">
    {messages.map((message, index) => <article key={index} data-role={message.role}>
      <strong>{message.role === "user" ? "You" : "Yardwork"}</strong>
      <p>{message.text}</p>
      {message.imageNames?.map((name, i) => <small className="workshop-chat-image-name" key={i}><Paperclip size={12} /> {name}</small>)}
      {index === messages.length - 1 && message.role === "assistant" && answer}
    </article>)}
  </div>;
}

export function ChatTargets({ project, selected, onSelect, onClear, partIds }: {
  project: Project;
  selected: readonly string[];
  onSelect: (id: string, extend: boolean) => void;
  onClear: () => void;
  partIds?: ReadonlySet<string>;
}) {
  const [search, setSearch] = useState("");
  const available = project.pieces.filter(({ id, offcut }) => !offcut && (!partIds || partIds.has(id)));
  const selectedParts = selected.flatMap((id) => available.find((piece) => piece.id === id) ?? []);
  const query = available.length > 3 ? search.toLowerCase().trim() : "";
  const choices = available.filter((part) => `${partLabel(project, part.id)} ${part.name}`.toLowerCase().includes(query));
  if (!available.length) return null;
  const partButtons = <div role="group" aria-label="Parts to edit" className="workshop-chat-parts">
    {choices.slice(0, 100).map((part) => <button type="button" key={part.id}
      aria-pressed={selected.includes(part.id)} onClick={(event) => onSelect(part.id, event.shiftKey || event.metaKey || event.ctrlKey)}>
      <b>{partLabel(project, part.id)}</b><span>{part.name}</span>
    </button>)}
    {!choices.length && <p>No matching parts.</p>}
  </div>;
  return <div className="workshop-chat-targets">
    {available.length <= 3 ? partButtons : <details>
      <summary><Box size={14} /> Parts {selectedParts.length > 0 && <span>{selectedParts.length} selected</span>}</summary>
      <input aria-label="Find a part" placeholder="Find by label or name" value={search} onChange={(event) => setSearch(event.target.value)} />
      {partButtons}
      <small>Hold Shift to extend the selection.</small>
    </details>}
    {!!selectedParts.length && <div className="workshop-chat-selection">
      {selectedParts.map((part) => <button type="button" key={part.id} title={`Deselect ${part.name}`} onClick={() => onSelect(part.id, true)}>
        {partLabel(project, part.id)} <X size={11} />
      </button>)}
      <button type="button" className="text-button" onClick={onClear}>Clear</button>
    </div>}
  </div>;
}

export function WorkshopChat({ project, saved, thread, selected, busy, starter, onBrowseIdeas, onSelect, onClear, onThread, onSubmit, onCancel, answer, proposal, reviewRequired, onRestorePlacements, onApply, onDiscard }: {
  project: Project;
  saved: readonly WorkspaceChat[];
  thread: WorkspaceChat | undefined;
  selected: readonly string[];
  busy: boolean;
  starter?: { text: string };
  onBrowseIdeas: () => void;
  onSelect: (id: string, extend: boolean) => void;
  onClear: () => void;
  onThread: (id: string | null) => void;
  onSubmit: (text: string, images?: PlannerImage[]) => void;
  onCancel: () => void;
  answer?: ReactNode;
  proposal?: { title: string; blocked?: string; requiresRebuild?: boolean; shelfDimensionChanges?: string };
  reviewRequired?: boolean;
  onRestorePlacements?: () => void;
  onApply: () => void;
  onDiscard: () => void;
}) {
  const [text, setText] = useState("");
  const [queuedStarter, setQueuedStarter] = useState("");
  const [history, setHistory] = useState(false);
  const [images, setImages] = useState<WorkshopAttachment[]>([]);
  const [readingImages, setReadingImages] = useState(false);
  const [uploadMessage, setUploadMessage] = useState("");
  const imageRequest = useRef<AbortController | null>(null);
  const pdfReaders = useRef(new Set<DrawingReader>());
  const imagePicker = useRef<HTMLInputElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const dictation = useWorkshopDictation((words) => setText((value) =>
    `${value}${value && !/\s$/.test(value) ? " " : ""}${words}`.slice(0, 3000)));
  const resetDictation = dictation.reset;
  const closePdfReaders = useCallback(() => {
    for (const reader of pdfReaders.current) reader.close();
    pdfReaders.current.clear();
  }, []);
  useEffect(() => () => {
    imageRequest.current?.abort();
    closePdfReaders();
  }, [closePdfReaders]);
  const resetDraft = useCallback(() => {
    setText("");
    setQueuedStarter("");
    resetDictation();
    imageRequest.current?.abort();
    imageRequest.current = null;
    closePdfReaders();
    setImages([]);
    setReadingImages(false);
    setUploadMessage("");
  }, [resetDictation, closePdfReaders]);
  useEffect(() => resetDraft(), [project.id, thread?.id, resetDraft]);
  useEffect(() => {
    if (!starter) return;
    if (composer.current?.value.trim()) setQueuedStarter(starter.text);
    else setText(starter.text);
  }, [starter]);
  function chooseThread(id: string | null) {
    setHistory(false);
    resetDraft();
    onThread(id);
    composer.current?.focus();
  }
  async function addImages(files: File[]) {
    if (busy || browserWorkshop || imageRequest.current || !files.length) return;
    const room = maxPlannerImages - images.length;
    if (!room) {
      setUploadMessage(`Attach up to ${maxPlannerImages} references per message.`);
      return;
    }
    const controller = new AbortController();
    imageRequest.current = controller;
    setReadingImages(true);
    const results = await Promise.allSettled(files.slice(0, room).map((file) => prepareWorkshopAttachment(file, controller.signal)));
    const prepared = results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
    if (controller.signal.aborted) {
      prepared.forEach(({ pdf }) => pdf?.reader.close());
      return;
    }
    imageRequest.current = null;
    setReadingImages(false);
    prepared.forEach(({ pdf }) => { if (pdf) pdfReaders.current.add(pdf.reader); });
    setImages((current) => [...current, ...prepared]);
    const failure = results.find((result) => result.status === "rejected");
    setUploadMessage(failure?.status === "rejected"
      ? failure.reason instanceof Error && failure.reason.name === "Error" ? failure.reason.message : "Couldn’t read that file. Try a PDF, JPG, PNG, or WebP."
      : files.length > room ? `Only the first ${room} of those references fit in this message.` : "");
    composer.current?.focus();
  }
  async function changePdfPage(attachment: WorkshopAttachment, page: number) {
    const pdf = attachment.pdf;
    if (!pdf || page === pdf.page || imageRequest.current) return;
    if (!Number.isInteger(page) || page < 1 || page > pdf.pages) {
      setUploadMessage(`Choose a PDF page from 1 to ${pdf.pages}.`);
      return;
    }
    const controller = new AbortController();
    imageRequest.current = controller;
    setReadingImages(true);
    setUploadMessage("");
    try {
      const image = await workshopPdfPage(pdf.reader, page, controller.signal);
      if (!controller.signal.aborted)
        setImages((current) => current.map((item) => item === attachment ? { image, pdf: { ...pdf, page } } : item));
    } catch {
      if (!controller.signal.aborted) setUploadMessage("Couldn’t open that PDF page. The previous page is still attached.");
    } finally {
      if (imageRequest.current === controller) {
        imageRequest.current = null;
        setReadingImages(false);
      }
    }
  }
  return <aside id="workshop-chat" className="workshop-chat" aria-label="Workshop chat">
    <header>
      <h2><MessageSquare size={17} /> Workshop chat</h2>
      <div className="workshop-chat-header-actions">
        {!!saved.length && <button type="button" className="icon-button" aria-label="Chat history"
          aria-expanded={history} aria-controls="workshop-chat-history" onClick={() => setHistory(!history)}><History size={16} /></button>}
        <button type="button" className="icon-button" aria-label="New workshop chat" disabled={busy} onClick={() => chooseThread(null)}><Plus size={17} /></button>
      </div>
    </header>
    {history && <div id="workshop-chat-history" role="group" aria-label="Saved chats">
      {saved.slice().reverse().map((entry) => <button type="button" key={entry.id} disabled={busy}
        aria-current={entry.id === thread?.id} onClick={() => chooseThread(entry.id)}>{entry.title}</button>)}
    </div>}
    <ChatTargets project={project} selected={selected} onSelect={onSelect} onClear={onClear} />
    {thread?.messages.length ? <ChatMessages messages={thread.messages} answer={answer} /> : <div className="workshop-chat-empty">
      <button type="button" className="text-button" onClick={onBrowseIdeas}>Browse home projects</button>
    </div>}
    {proposal && <div className="workshop-proposal-actions" aria-label="Current proposal">
      <strong>{proposal.title}</strong>
      {proposal.shelfDimensionChanges && <p>{proposal.shelfDimensionChanges}</p>}
      {proposal.blocked && <p role="status">{proposal.blocked}</p>}
      {reviewRequired && <p>Resolve the review findings before building.</p>}
      <div>
        <button type="button" className="button primary" disabled={busy || !!proposal.blocked} onClick={onApply}>
          {proposal.requiresRebuild ? "Apply reviewed changes" : "Apply proposal"}
        </button>
        {onRestorePlacements && <button type="button" className="button secondary" disabled={busy} onClick={onRestorePlacements}>Restore selected placements</button>}
        <button type="button" className="button secondary" disabled={busy} onClick={onDiscard}>Discard</button>
      </div>
    </div>}
    <form onDragOver={(event) => {
      if (!browserWorkshop && event.dataTransfer.types.includes("Files")) event.preventDefault();
    }} onDrop={(event) => {
      if (!browserWorkshop && event.dataTransfer.files.length) {
        event.preventDefault();
        void addImages(Array.from(event.dataTransfer.files));
      }
    }} onSubmit={(event) => {
      event.preventDefault();
      if (!busy && !imageRequest.current && !readingImages && dictation.state === "idle" && (text.trim() || images.length)) {
        onSubmit(text.trim() || "Design from these references.", images.length ? images.map(({ image }) => image) : undefined);
        setText("");
        setQueuedStarter("");
        closePdfReaders();
        setImages([]);
        setUploadMessage("");
        dictation.reset();
      }
    }}>
      {!!images.length && <ul className="workshop-chat-images" aria-label="Attached references">
        {images.map((attachment, index) => <li key={index}>
          <img src={attachment.image.dataUrl} alt={attachment.image.name} />
          <button type="button" className="icon-button" aria-label={`Remove ${attachment.image.name}`} disabled={readingImages} onClick={() => {
            if (attachment.pdf) {
              attachment.pdf.reader.close();
              pdfReaders.current.delete(attachment.pdf.reader);
            }
            setImages((current) => current.filter((_, i) => i !== index));
            setUploadMessage("");
          }}><X size={13} /></button>
          {attachment.pdf && attachment.pdf.pages > 1 && <label className="workshop-pdf-page">
            Page <input key={attachment.image.name} type="number" aria-label={`PDF page for attachment ${index + 1}`}
              min={1} max={attachment.pdf.pages} defaultValue={attachment.pdf.page} disabled={readingImages || busy}
              onBlur={(event) => {
                const page = event.currentTarget.valueAsNumber;
                event.currentTarget.value = String(attachment.pdf!.page);
                void changePdfPage(attachment, page);
              }} onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
              }} />
          </label>}
        </li>)}
      </ul>}
      {queuedStarter && <button type="button" className="text-button" onClick={() => {
        setText(queuedStarter);
        setQueuedStarter("");
        composer.current?.focus();
      }}>Replace draft with project starter</button>}
      <textarea ref={composer} aria-label="Message workshop chat" placeholder="Describe your build or edit…" rows={2} maxLength={3000} value={text}
        onChange={(event) => setText(event.target.value)} onPaste={(event) => {
          const pasted = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith("image/"));
          if (!browserWorkshop && pasted.length && !busy && !readingImages) {
            if (!event.clipboardData.getData("text/plain")) event.preventDefault();
            void addImages(pasted);
          }
        }} onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }} />
      {(uploadMessage || readingImages) && <p className="workshop-chat-input-status" role="status">{readingImages ? "Preparing references…" : uploadMessage}</p>}
      {(dictation.state !== "idle" || dictation.message) && <p className="workshop-chat-input-status" role="status">
        {dictation.state === "starting" ? "Waiting for your microphone…" : dictation.state === "listening" ? "Listening…"
          : dictation.state === "finishing" ? "Finishing voice typing…" : dictation.message}
      </p>}
      <div className="workshop-chat-send">
        <div className="workshop-chat-input-tools">
          {!browserWorkshop && <>
            <input ref={imagePicker} type="file" accept="image/*,application/pdf,.pdf" multiple hidden aria-label="Choose reference pictures"
              onChange={(event) => {
                void addImages(Array.from(event.currentTarget.files ?? []));
                event.currentTarget.value = "";
              }} />
            <button type="button" className="icon-button" aria-label="Attach pictures or PDFs" title="Attach a picture or PDF for your AI planner"
              disabled={busy || readingImages || images.length >= maxPlannerImages} onClick={() => imagePicker.current?.click()}><Paperclip size={17} /></button>
          </>}
          <button type="button" className="icon-button" aria-label={dictation.state === "idle" ? "Start dictation" : "Stop dictation"}
            aria-pressed={dictation.state !== "idle"} title="Voice typing through your browser"
            disabled={busy || dictation.state === "finishing"} onClick={dictation.toggle}>
            {dictation.state === "idle" ? <Mic size={17} /> : <Square size={15} />}
          </button>
        </div>
        {busy && <span role="status"><Loader2 size={14} className="spin" /> Working… <button type="button" className="text-button" onClick={onCancel}>Cancel</button></span>}
        <button type="submit" className="button primary" aria-label="Send workshop message"
          disabled={busy || readingImages || dictation.state !== "idle" || (!text.trim() && !images.length)}><ArrowUp size={17} /></button>
      </div>
    </form>
  </aside>;
}
