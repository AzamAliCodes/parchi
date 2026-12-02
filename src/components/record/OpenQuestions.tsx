interface Props {
  readonly questions: readonly string[];
}

export function OpenQuestions({ questions }: Props) {
  if (questions.length === 0) return null;
  return (
    <section aria-labelledby="questions-title" className="flex flex-col gap-2">
      <h2 id="questions-title" className="text-title">
        Open questions
      </h2>
      <ul className="flex list-disc flex-col gap-1 pl-6">
        {questions.map((question) => (
          <li key={question}>{question}</li>
        ))}
      </ul>
    </section>
  );
}
