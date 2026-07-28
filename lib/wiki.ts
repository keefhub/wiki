import { gql, GraphQLClient } from "graphql-request";
import { getConfig } from "./config";
import { mapWithConcurrency } from "./concurrency";

const PAGE_FETCH_CONCURRENCY = 5;

type WikiPage = {
  id: string;
  title: string;
  path: string;
  content: string;
};

export type WikiFetchResult = {
  pages: WikiPage[];
  failedPageIds: string[];
};

type WikiPagesResponse = {
  pages: {
    list: Array<{ id: string; path: string; title: string }>;
  };
};

type WikiPageResponse = {
  pages: {
    single: {
      id: string;
      title: string;
      path: string;
      content: string;
    } | null;
  };
};

const singleQuery = gql`
  query getPage($id: Int!) {
    pages {
      single(id: $id) {
        id
        title
        path
        content
      }
    }
  }
`;

export async function fetchWikiPages(): Promise<WikiFetchResult> {
  const config = getConfig();
  const client = new GraphQLClient(
    `${config.wikiBaseUrl}${config.wikiGraphqlPath}`,
    config.wikiApiToken
      ? { headers: { Authorization: `Bearer ${config.wikiApiToken}` } }
      : undefined
  );

  const listQuery = gql`
    {
      pages {
        list {
          id
          path
          title
        }
      }
    }
  `;

  const listData = await client.request<WikiPagesResponse>(listQuery);

  const singles = await mapWithConcurrency(
    listData.pages.list,
    PAGE_FETCH_CONCURRENCY,
    async (page) => {
      try {
        const singleData = await client.request<WikiPageResponse>(
          singleQuery,
          { id: page.id }
        );
        return singleData.pages.single;
      } catch {
        return null;
      }
    }
  );

  const pages: WikiPage[] = [];
  const failedPageIds: string[] = [];

  listData.pages.list.forEach((page, index) => {
    const single = singles[index];
    if (single) {
      pages.push({
        id: single.id,
        title: single.title,
        path: single.path,
        content: single.content,
      });
    } else {
      failedPageIds.push(page.id);
    }
  });

  // TODO: Add pagination support for pages.list — wiki.js may limit results;
  // for large wikis we need to paginate through all pages.
  return { pages, failedPageIds };
}
