import React from 'react';

function stripControlChars(input: string): string {
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

const INLINE_TOKEN_REGEX = /(\*\*[^*]+\*\*|\*[^*]+\*|\bRp\.?\s*\d[\d.,]*)/gi;

function renderInlineNodes(
  lineContent: string,
  strongClass: string,
  keyPrefix: string,
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let partIdx = 0;
  const regex = new RegExp(INLINE_TOKEN_REGEX.source, 'gi');
  let match: RegExpExecArray | null;

  while ((match = regex.exec(lineContent)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(lineContent.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${partIdx++}`;

    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      const inner = token.slice(2, -2);
      nodes.push(
        <strong key={key} className={strongClass}>
          {renderRupiahTokens(inner, `${key}-rp`)}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      const inner = token.slice(1, -1);
      nodes.push(
        <em key={key}>
          {renderRupiahTokens(inner, `${key}-rp`)}
        </em>,
      );
    } else {
      nodes.push(
        <span key={key} className="tabular-nums font-semibold">
          {token}
        </span>,
      );
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < lineContent.length) {
    nodes.push(lineContent.slice(lastIndex));
  }

  return nodes;
}

function renderRupiahTokens(text: string, keyPrefix: string): React.ReactNode[] {
  const rpRegex = /\bRp\.?\s*\d[\d.,]*/gi;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let idx = 0;
  let match: RegExpExecArray | null;

  while ((match = rpRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    nodes.push(
      <span key={`${keyPrefix}-${idx++}`} className="tabular-nums font-semibold">
        {match[0]}
      </span>,
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function renderSafeMarkdown(text: string, isAi = true): React.ReactNode {
  if (!text) return null;
  const sanitized = stripControlChars(String(text));

  const strongClass = isAi
    ? 'font-semibold text-[#112F58] dark:text-white'
    : 'font-semibold text-white';

  const lines = sanitized.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let bulletBuffer: React.ReactNode[] = [];
  let blockIdx = 0;

  const flushBullets = () => {
    if (bulletBuffer.length > 0) {
      blocks.push(
        <ul key={`ul-${blockIdx++}`} className="list-disc pl-4 space-y-1 mb-0">
          {bulletBuffer}
        </ul>,
      );
      bulletBuffer = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushBullets();
      continue;
    }

    const bulletMatch = rawLine.match(/^\s*(?:[-*•])\s+(.+)$/);
    if (bulletMatch) {
      const liKey = `li-${blockIdx}-${bulletBuffer.length}`;
      bulletBuffer.push(
        <li key={liKey}>{renderInlineNodes(bulletMatch[1], strongClass, liKey)}</li>,
      );
    } else {
      flushBullets();
      const pKey = `p-${blockIdx++}`;
      blocks.push(
        <p key={pKey} className="mb-0">
          {renderInlineNodes(trimmed, strongClass, pKey)}
        </p>,
      );
    }
  }

  flushBullets();
  return <>{blocks}</>;
}
