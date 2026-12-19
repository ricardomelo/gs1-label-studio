import { LOCK_ACTIONS, reservedBank, type LockAction, type ReservedPassword, type UhfChip } from "@gs1-label-studio/core";
import { t } from "./i18n.ts";

// The reserved bank (backlog 8.13 c, ADR 0008 section 5): the kill and access passwords as the chip holds them, and
// what the Gen2 Lock command does to a bank or a password. Drawn and explained only: the studio writes neither, as a
// wrong password or lock makes a tag unusable and no printer here has proven the commands (ADR 0008 section 4).

const FIELDS = (): Record<ReservedPassword["field"], string> => ({ kill: t("Kill password"), access: t("Access password") });

/** What the password is on this chip, after its address and size. */
function holds(password: ReservedPassword): string {
  switch (password.holds) {
    case "none":
      return t("Not on this chip: it acts as a zero password, permanently locked.");
    default:
      if (password.holds === "shared" && password.field === "access") return t("The same password as the kill password, in the same memory: writing or locking one changes the other.");
      return password.field === "kill"
        ? t("Zero until written; a tag whose kill password is zero cannot be killed.")
        : t("Zero until written; once it is not zero, a reader gives it before it may write a locked bank.");
  }
}

const ACTIONS = (): Record<LockAction["id"], [string, string, string]> => ({
  unlocked: [t("Unlocked"), t("Writable by any reader"), t("Readable and writable by any reader")],
  "permanently-unlocked": [t("Permanently unlocked"), t("Writable by any reader, and can never be locked"), t("Readable and writable by any reader, and can never be locked")],
  locked: [t("Locked"), t("Writable only after the access password"), t("Readable and writable only after the access password")],
  "permanently-locked": [t("Permanently locked"), t("Never writable again"), t("Never readable or writable again")],
});

/** Step 3's reserved bank, closed until opened: it is not written here. */
export function ReservedBank({ chip }: { chip: UhfChip | undefined }) {
  const bank = reservedBank(chip);
  const names = FIELDS();
  const actions = ACTIONS();
  return (
    <details className="reserved-bank" data-testid="reserved-bank">
      <summary>{t("The reserved bank: passwords and locking")}</summary>
      <div className="block-bar" aria-hidden="true">
        {bank.map((p) => (
          <span key={p.field} className={`block r-${p.holds}`} style={{ flexGrow: p.bits }}>
            {names[p.field]}
          </span>
        ))}
      </div>
      <ul className="passwords">
        {bank.map((p) => (
          <li key={p.field} data-holds={p.holds}>
            <strong>{names[p.field]}</strong> {t("({bits} bits at {address})", { bits: p.bits, address: `${p.start.toString(16).toUpperCase().padStart(2, "0")}h` })}: {holds(p)}
          </li>
        ))}
      </ul>
      <p className="hint small">
        {chip ? <>{t("From the maker's data sheet:")} <cite>{chip.reservedSource}</cite></> : t("Any Gen2 tag: a chip that has no access password acts as though it were zero and permanently locked.")}
      </p>
      <table className="blocks locks">
        <caption>{t("What locking does (Gen2's Lock command)")}</caption>
        <thead>
          <tr>
            <th>{t("Lock")}</th>
            <th>{t("EPC, TID or user memory")}</th>
            <th>{t("A password")}</th>
          </tr>
        </thead>
        <tbody>
          {LOCK_ACTIONS.map((a) => (
            <tr key={a.id}>
              <td>{actions[a.id][0]} <code>{`${a.lock}${a.permalock}`}</code></td>
              <td>{actions[a.id][1]}</td>
              <td>{actions[a.id][2]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">
        {t("Not written here: a wrong password or a permanent lock cannot be undone, and no printer here has proven the commands that write them. Set them with your encoder's or printer's own software, and keep the passwords.")}
      </p>
    </details>
  );
}
