export type ErrorMessageProps = {
  message: string;
};

export function ErrorMessage({ message }: ErrorMessageProps) {
  return (
    <p
      role="alert"
      className="rounded-field border border-danger-line bg-danger-soft px-3.5 py-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-danger"
    >
      {message}
    </p>
  );
}
