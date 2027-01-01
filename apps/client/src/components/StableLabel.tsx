import "../stable-label.css";

export function StableLabel({ children, options }: { children: string; options: readonly string[] }) {
  return <span className="stable-label" data-options={options.join("\n")}>{children}</span>;
}
