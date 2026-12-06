import { useCallback, useEffect, useRef, useState } from "react";

type Recognition = {
  lang: string;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((event: {
    resultIndex: number;
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export function useWorkshopDictation(append: (words: string) => void) {
  const [state, setState] = useState<"idle" | "starting" | "listening" | "finishing">("idle");
  const [message, setMessage] = useState("");
  const active = useRef<Recognition | null>(null);
  const deadline = useRef<number | undefined>(undefined);
  const browser = window as SpeechWindow;
  const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  useEffect(() => () => {
    window.clearTimeout(deadline.current);
    const recognition = active.current;
    active.current = null;
    recognition?.abort();
  }, []);

  const reset = useCallback(() => {
    window.clearTimeout(deadline.current);
    const recognition = active.current;
    active.current = null;
    recognition?.abort();
    setState("idle");
    setMessage("");
  }, []);

  function toggle() {
    if (active.current) {
      if (state === "starting") {
        reset();
        return;
      }
      setState("finishing");
      active.current.stop();
      return;
    }
    if (!Speech) {
      setMessage("Voice typing is unavailable here. Use your device’s dictation or type your message.");
      return;
    }
    setMessage("");
    const recognition = new Speech();
    active.current = recognition;
    recognition.lang = navigator.language;
    recognition.continuous = true;
    let heardSpeech = false;
    let failed = false;
    recognition.onstart = () => {
      if (active.current !== recognition) return;
      window.clearTimeout(deadline.current);
      setState("listening");
    };
    recognition.onresult = ({ resultIndex, results }) => {
      if (active.current !== recognition) return;
      const words = Array.from(results).slice(resultIndex).filter((result) => result.isFinal)
        .map((result) => result[0].transcript.trim()).filter(Boolean).join(" ");
      if (words) {
        heardSpeech = true;
        append(words);
      }
    };
    recognition.onerror = ({ error }) => {
      if (active.current !== recognition) return;
      failed = true;
      setMessage(error === "not-allowed" || error === "service-not-allowed"
        ? "Allow microphone access in your browser to dictate."
        : error === "no-speech" ? "I didn’t hear anything. Try the mic again."
          : "Voice typing is unavailable right now. You can still type.");
    };
    recognition.onend = () => {
      if (active.current !== recognition) return;
      window.clearTimeout(deadline.current);
      active.current = null;
      setState("idle");
      if (!heardSpeech && !failed) setMessage("I didn’t hear anything. Try the mic again.");
    };
    try {
      setState("starting");
      deadline.current = window.setTimeout(() => {
        if (active.current !== recognition) return;
        reset();
        setMessage("The browser’s voice service didn’t start. Try the mic again or use your device’s dictation.");
      }, 20_000);
      recognition.start();
    } catch {
      reset();
      setMessage("Couldn’t start voice typing. Check your microphone access.");
    }
  }
  return { state, message, toggle, reset };
}
