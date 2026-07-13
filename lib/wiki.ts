import { gql, GraphQLClient } from "graphql-request";
import { getConfig } from "./config";

type WikiPage = {
  id: string;
  title: string;
  path: string;
  content: string;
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

export async function fetchWikiPages(): Promise<WikiPage[]> {
  const config = getConfig();
  const client = new GraphQLClient(
    `${config.wikiBaseUrl}${config.wikiGraphqlPath}`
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

  const pages: WikiPage[] = [];

  for (const page of listData.pages.list) {
    const singleQuery = gql`
      query getPage($id: String!) {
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

    try {
      const singleData = await client.request<WikiPageResponse>(singleQuery, { id: page.id });
      if (singleData.pages.single) {
        pages.push({
          id: singleData.pages.single.id,
          title: singleData.pages.single.title,
          path: singleData.pages.single.path,
          content: singleData.pages.single.content,
        });
      }
    } catch {
      // Skip pages that fail to fetch individually
    }
  }

  // TODO: Add pagination support for pages.list — wiki.js may limit results;
  // for large wikis we need to paginate through all pages.
  return pages;
}
