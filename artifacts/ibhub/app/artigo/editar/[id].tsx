import React from "react";
import { useLocalSearchParams } from "expo-router";
import ArticleComposer from "@/components/articles/ArticleComposer";

export default function EditArticleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ArticleComposer articleId={id ? String(id) : undefined} />;
}
