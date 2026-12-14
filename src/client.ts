import type { Category, Post } from "./types";

// CMS(cms-admin の Supabase)から、公開中の記事だけを読む。読み取り専用の公開キー(anon)を使う。
// 環境変数の読み取りは各サイトの側で行い、ここには値を渡す(パッケージが import.meta.env に依存しないため)。
// 設定が足りないときは「記事なし」として扱う。

export type CmsConfig = {
  supabaseUrl: string | undefined;
  anonKey: string | undefined;
  tenantId: string | undefined;
  // R2 の公開 URL(末尾スラッシュなし)
  mediaBaseUrl: string | undefined;
  // 記事の URL(/{slug})がほかのページと重なるときに、記事として公開しない slug
  reservedSlugs?: string[];
};

type Row = {
  slug: string;
  title: string;
  excerpt: string | null;
  thumbnail_url: string | null;
  published_at: string | null;
  updated_at: string;
  seo_title: string | null;
  seo_description: string | null;
  content: unknown;
  category: Category | null;
};

const COLUMNS =
  "slug,title,excerpt,thumbnail_url,published_at,updated_at,seo_title,seo_description,content,category:categories(name,slug)";

export function createCmsClient(config: CmsConfig) {
  const { supabaseUrl, anonKey, tenantId, mediaBaseUrl } = config;
  const reserved = new Set(config.reservedSlugs ?? []);

  async function query<T>(path: string): Promise<T[]> {
    if (!supabaseUrl || !anonKey || !tenantId) return [];
    const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
    });
    if (!response.ok) {
      throw new Error(`CMS の取得に失敗しました (${response.status}): ${path.split("?")[0]}`);
    }
    return response.json() as Promise<T[]>;
  }

  function toPost(row: Row): Post {
    return {
      slug: row.slug,
      title: row.title,
      excerpt: row.excerpt,
      thumbnailUrl: row.thumbnail_url && mediaBaseUrl ? `${mediaBaseUrl}/${row.thumbnail_url}` : null,
      category: row.category,
      publishedAt: row.published_at ?? row.updated_at,
      updatedAt: row.updated_at,
      seoTitle: row.seo_title,
      seoDescription: row.seo_description,
      content: row.content,
    };
  }

  // ビルド中に何度も呼ばれるので、取得は1回だけにする
  let postsPromise: Promise<Post[]> | undefined;
  let categoriesPromise: Promise<Category[]> | undefined;

  function getPosts(): Promise<Post[]> {
    postsPromise ??= query<Row>(
      `articles?select=${COLUMNS}&tenant_id=eq.${tenantId}&status=eq.published&order=published_at.desc`,
    ).then((rows) =>
      rows
        .filter((row) => {
          if (!reserved.has(row.slug)) return true;
          console.warn(`[cms] slug "${row.slug}" は予約済みのため、記事として公開しません`);
          return false;
        })
        .map(toPost),
    );
    return postsPromise;
  }

  async function getPostsByCategory(categorySlug: string): Promise<Post[]> {
    return (await getPosts()).filter((post) => post.category?.slug === categorySlug);
  }

  async function getRelatedPosts(post: Post, limit = 3): Promise<Post[]> {
    if (!post.category) return [];
    const sameCategory = await getPostsByCategory(post.category.slug);
    return sameCategory.filter((other) => other.slug !== post.slug).slice(0, limit);
  }

  function getCategories(): Promise<Category[]> {
    categoriesPromise ??= query<Category>(`categories?select=name,slug&tenant_id=eq.${tenantId}&order=name.asc`);
    return categoriesPromise;
  }

  return { getPosts, getPostsByCategory, getRelatedPosts, getCategories };
}
