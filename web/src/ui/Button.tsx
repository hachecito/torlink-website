import type { ButtonHTMLAttributes } from "react";

// The one button of the app. Usage rules live at the top of app.css.
type Variant = "primary" | "tonal" | "secondary" | "ghost";
type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "md" | "sm"; danger?: boolean };

export function Button({ variant = "secondary", size = "md", danger = false, className = "", type = "button", ...rest }: Props) {
  const cls = ["btn", `btn-${variant}`, size === "sm" ? "btn-sm" : "", danger ? "is-danger" : "", className].filter(Boolean).join(" ");
  return <button type={type} className={cls} {...rest} />;
}
