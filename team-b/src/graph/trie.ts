// Team B: Prefix tree (Trie) for fast skill-tag autocomplete suggestions.
// Populated whenever student or drive profiles are synced from Team C.
class TrieNode {
  public readonly children = new Map<string, TrieNode>();
  public isEnd = false;
  public word: string | null = null;
}

export class SkillTrie {
  private readonly root = new TrieNode();

  insert(term: string): void {
    const normalized = term.trim();
    if (!normalized) return;
    let curr = this.root;
    for (const ch of normalized.toLowerCase()) {
      let next = curr.children.get(ch);
      if (!next) {
        next = new TrieNode();
        curr.children.set(ch, next);
      }
      curr = next;
    }
    curr.isEnd = true;
    curr.word = normalized;
  }

  suggest(prefix: string, limit = 10): string[] {
    let curr = this.root;
    for (const ch of prefix.trim().toLowerCase()) {
      const next = curr.children.get(ch);
      if (!next) return [];
      curr = next;
    }
    const results: string[] = [];
    const dfs = (node: TrieNode) => {
      if (results.length >= limit) return;
      if (node.isEnd && node.word) results.push(node.word);
      for (const child of node.children.values()) dfs(child);
    };
    dfs(curr);
    return results;
  }
}
