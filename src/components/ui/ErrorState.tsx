import { type AppErrorCode, ERROR_COPY, errorMessage } from "@/domain/errors";

import { Button } from "./Button";

interface Props {
  readonly code: AppErrorCode;
  readonly onRetry?: (() => void) | undefined;
}

function SetupSteps() {
  return (
    <section aria-labelledby="setup-title" className="column sheet flex flex-col gap-4">
      <h1 id="setup-title" className="text-display">
        Parchi needs a Gemini API key
      </h1>
      <p>{errorMessage("API_KEY_MISSING")} Documents cannot be read without one.</p>
      <ol className="flex list-decimal flex-col gap-2 pl-6">
        <li>
          Create a key in{" "}
          <a className="underline" href="https://aistudio.google.com/apikey">
            Google AI Studio
          </a>
          .
        </li>
        <li>
          Put <code className="font-mono">GEMINI_API_KEY=your-key</code> in{" "}
          <code className="font-mono">.env.local</code> (or the host&apos;s environment
          settings), then restart the server.
        </li>
      </ol>
    </section>
  );
}

export function ErrorState({ code, onRetry }: Props) {
  if (code === "API_KEY_MISSING") return <SetupSteps />;
  const copy = ERROR_COPY[code];
  return (
    <div
      role="alert"
      className="border-rule bg-raised flex flex-col gap-2 rounded border p-4"
    >
      <p>{errorMessage(code)}</p>
      {onRetry && copy.retryable ? (
        <Button className="self-start" onClick={onRetry}>
          {copy.recovery}
        </Button>
      ) : null}
    </div>
  );
}
