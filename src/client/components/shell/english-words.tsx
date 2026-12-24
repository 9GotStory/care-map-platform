/** The English words the Thai interface shows. Codes and abbreviations (ADL, PM2.5) are not marked. */
const ENGLISH_WORDS = /(Care Map|User ID)/;

/**
 * Thai text, with the English words in it marked as English, so that a screen reader
 * does not read them with its Thai voice (WCAG 3.1.2; 9GotStory/care-map#89). It is one
 * element, so that it stays one line of text in a flex or grid container.
 */
export function EnglishWords({ children }: { children: string }) {
  // Split on a captured group: every second part is one of the words.
  const parts = children.split(ENGLISH_WORDS);
  return (
    <span>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <span key={index} lang="en">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </span>
  );
}
