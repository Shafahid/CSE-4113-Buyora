import { Workspace } from "@/components/workspace";
import "@/components/features.css";
export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <Workspace>{children}</Workspace>;
}
