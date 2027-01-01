/** Agent results shared by server and browser. Import-free. */

export type ActionItem = {
  /** Favourite/collection subject type, e.g. "sticker" or "sticker_sheet". */
  subjectType: string;
  subjectId: string;
  title: string;
};

/** A suggestion only. Nothing changes until the user confirms it. */
export type ProposedAction =
  | { type: "favourite"; items: ActionItem[] }
  | {
      type: "add_to_collection";
      collection: { slug: string; name: string };
      items: ActionItem[];
    }
  | { type: "create_collection"; name: string; items: ActionItem[] };
