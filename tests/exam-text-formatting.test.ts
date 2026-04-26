import { describe, expect, it } from 'vitest';
import { formatExamText, splitFlattenedExamText } from '@/components/question-review';

describe('formatExamText', () => {
  it('splits high-confidence flattened exam markers into list items without rewriting text', () => {
    expect(formatExamText('You need to meet these requirements. Requirement 1: Encrypt storage. Requirement 2: Rotate keys.')).toEqual([
      { type: 'paragraph', text: 'You need to meet these requirements.' },
      { type: 'list', items: ['Requirement 1: Encrypt storage.', 'Requirement 2: Rotate keys.'] },
    ]);
  });

  it('keeps existing newlines as paragraph boundaries', () => {
    expect(formatExamText('First paragraph.\nSecond paragraph.')).toEqual([
      { type: 'paragraph', text: 'First paragraph.' },
      { type: 'paragraph', text: 'Second paragraph.' },
    ]);
  });

  it('renders explicit bullets as list items', () => {
    expect(formatExamText('Choose the correct services:\n- Azure Storage\n- Azure Key Vault')).toEqual([
      { type: 'paragraph', text: 'Choose the correct services:' },
      { type: 'list', items: ['- Azure Storage', '- Azure Key Vault'] },
    ]);
  });

  it('splits semicolon lists only when clearly introduced by a list label', () => {
    expect(formatExamText('Requirements: encrypt data; rotate keys; monitor access')).toEqual([
      { type: 'paragraph', text: 'Requirements:' },
      { type: 'list', items: ['encrypt data', 'rotate keys', 'monitor access'] },
    ]);

    expect(formatExamText('Use Blob Storage; it is durable; it supports tiers.')).toEqual([
      { type: 'paragraph', text: 'Use Blob Storage; it is durable; it supports tiers.' },
    ]);
  });
});

describe('splitFlattenedExamText', () => {
  it('inserts boundaries before statement, box, step, and task markers', () => {
    expect(splitFlattenedExamText('Statement 1: Yes Statement 2: No Box 1: East US Step 1: Create Task 1: Verify')).toBe(
      'Statement 1: Yes\nStatement 2: No\nBox 1: East US\nStep 1: Create\nTask 1: Verify',
    );
  });
});
