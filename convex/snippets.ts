import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

export const getSnippets = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("snippets").order("desc").take(100);
  },
});

export const getStarredSnippets = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];

    const stars = await ctx.db
      .query("stars")
      .withIndex("by_user_id", (q) => q.eq("userId", identity.subject))
      .order("desc")
      .take(100);

    const snippets = await Promise.all(
      stars.map((star) => ctx.db.get("snippets", star.snippetId)),
    );

    return snippets.filter((snippet) => snippet !== null);
  },
});

export const getSnippetById = query({
  args: { snippetId: v.id("snippets") },
  handler: async (ctx, args) => {
    return await ctx.db.get("snippets", args.snippetId);
  },
});

export const getComments = query({
  args: { snippetId: v.id("snippets") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("snippetComments")
      .withIndex("by_snippet_id", (q) => q.eq("snippetId", args.snippetId))
      .order("desc")
      .take(100);
  },
});

export const isSnippetStarred = query({
  args: { snippetId: v.id("snippets") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return false;

    const star = await ctx.db
      .query("stars")
      .withIndex("by_user_id_and_snippet_id", (q) =>
        q.eq("userId", identity.subject).eq("snippetId", args.snippetId),
      )
      .first();

    return star !== null;
  },
});

export const getSnippetStarCount = query({
  args: { snippetId: v.id("snippets") },
  handler: async (ctx, args) => {
    const stars = await ctx.db
      .query("stars")
      .withIndex("by_snippet_id", (q) => q.eq("snippetId", args.snippetId))
      .collect();

    return stars.length;
  },
});

export const createSnippet = mutation({
  args: {
    title: v.string(),
    language: v.string(),
    code: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();

    if (!identity) {
      throw new Error("You must be signed in to share a snippet");
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_user_id")
      .filter((q) => q.eq(q.field("userId"), identity.subject))
      .first();

    if (!user) {
      throw new Error("User not found");
    }

    return await ctx.db.insert("snippets", {
      userId: identity.subject,
      title: args.title,
      language: args.language,
      code: args.code,
      userName: user.name,
    });
  },
});

export const addComment = mutation({
  args: {
    snippetId: v.id("snippets"),
    content: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("You must be signed in to comment");
    }

    const snippet = await ctx.db.get("snippets", args.snippetId);
    if (!snippet) {
      throw new Error("Snippet not found");
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_user_id", (q) => q.eq("userId", identity.subject))
      .first();
    if (!user) {
      throw new Error("User not found");
    }

    return await ctx.db.insert("snippetComments", {
      snippetId: args.snippetId,
      content: args.content,
      userId: identity.subject,
      userName: user.name,
    });
  },
});

export const deleteComment = mutation({
  args: { commentId: v.id("snippetComments") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("You must be signed in to delete a comment");
    }

    const comment = await ctx.db.get("snippetComments", args.commentId);
    if (!comment) {
      throw new Error("Comment not found");
    }

    if (comment.userId !== identity.subject) {
      throw new Error("You can only delete your own comments");
    }

    await ctx.db.delete("snippetComments", args.commentId);
  },
});

export const starSnippet = mutation({
  args: { snippetId: v.id("snippets") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("You must be signed in to star a snippet");
    }

    const existingStar = await ctx.db
      .query("stars")
      .withIndex("by_user_id_and_snippet_id", (q) =>
        q.eq("userId", identity.subject).eq("snippetId", args.snippetId),
      )
      .first();

    if (existingStar) {
      await ctx.db.delete("stars", existingStar._id);
      return;
    }

    const snippet = await ctx.db.get("snippets", args.snippetId);
    if (!snippet) {
      throw new Error("Snippet not found");
    }

    await ctx.db.insert("stars", {
      userId: identity.subject,
      snippetId: args.snippetId,
    });
  },
});

export const deleteSnippet = mutation({
  args: { snippetId: v.id("snippets") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();

    if (!identity) {
      throw new Error("You must be signed in to delete a snippet");
    }

    const snippet = await ctx.db.get("snippets", args.snippetId);
    if (!snippet) {
      throw new Error("Snippet not found");
    }

    if (snippet.userId !== identity.subject) {
      throw new Error("You can only delete your own snippets");
    }

    await ctx.db.delete("snippets", args.snippetId);
  },
});
