/**
 * What each of the first tribe says that nobody else would, by moment. Drafted with tools/dialogue, picked by hand.
 * Game.greeting and Game.line decide when a moment is true; nothing here may be said outside it.
 */
export interface OwnLines {
  /** The first time you talk to them, by day, before the fire. `shining`: only while you wear the coat. */
  stranger?: string[]; shining?: string[];
  /** Once they know you. `bare`: your arms show (the hide wrap, not the coat). */
  curious?: string[]; bare?: string[];
  night?: string[]; wolf?: string[]; hungry?: string[]; herd?: string[]; firelit?: string[];
}

export const TRIBE_LINES: Record<string, OwnLines> = {
  Ka: {
    stranger: ['"You have no mud on feet. Where cave?"', '"Why you walk here? Go back."'],
    herd: ['"Do not move. They crush our bones."'],
  },
  Mira: {
    shining: ['"Your skin is hard like beetle shell. Where did you find it?"'],
    night: ['"The wind smells like wet wolf. Pull your hide higher."'],
  },
  Tor: {
    hungry: ['"Sticks are too slow. The deer run fast on the hill."'],
    herd: ['"Let the big ones go. Our sticks cannot hurt them."'],
  },
  Ena: {
    shining: ['"You wear shiny skin. Are you cold?"'],
    bare: ['"You have no marks on your arms. Do wolves bite you?"'],
    night: ['"The wind is very cold. The little ones cannot sleep."'],
    firelit: ['"It makes red light. The little ones stop crying."'],
  },
  Bru: {
    herd: ['"Those ones have big teeth. They will crush your foot like a nut."'],
    firelit: ['"You made that red light from nothing. Show me your hands again."'],
  },
  Lio: {
    curious: ['"What is behind the high ridge? Is it flat?"'],
    night: ['"I hear teeth in the grass. Are they yours or mine?"', '"The dark is very big tonight. We are small."'],
    wolf: ['"That wolf is too big. We should eat it first."'],
  },
};
