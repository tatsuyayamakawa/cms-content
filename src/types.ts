export interface Category {
  name: string;
  slug: string;
}

export interface Post {
  slug: string;
  title: string;
  excerpt: string | null;
  // 公開用の完全な URL(R2 の公開URL + key)。無ければ null
  thumbnailUrl: string | null;
  category: Category | null;
  publishedAt: string;
  updatedAt: string;
  seoTitle: string | null;
  seoDescription: string | null;
  // Tiptap の本文 JSON
  content: unknown;
}
