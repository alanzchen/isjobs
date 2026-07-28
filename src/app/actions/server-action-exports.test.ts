import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const sourceRoot = path.join(process.cwd(), "src");

describe("use server module exports", () => {
  for (const filePath of sourceFiles(sourceRoot)) {
    const sourceText = readFileSync(filePath, "utf8");
    const sourceFile = ts.createSourceFile(
      filePath,
      sourceText,
      ts.ScriptTarget.Latest,
      true,
      filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    if (!hasUseServerDirective(sourceFile)) {
      continue;
    }

    it(`${path.relative(process.cwd(), filePath)} exports only async functions`, () => {
      const invalidExports = sourceFile.statements
        .filter(isRuntimeExport)
        .filter((statement) => !isAsyncFunctionExport(statement))
        .map((statement) => {
          const line = sourceFile.getLineAndCharacterOfPosition(
            statement.getStart(sourceFile),
          ).line + 1;
          return `${ts.SyntaxKind[statement.kind]} at line ${line}`;
        });

      expect(invalidExports).toEqual([]);
    });
  }
});

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(entryPath);
    }
    if (
      entry.isFile()
      && /\.(?:ts|tsx)$/.test(entry.name)
      && !/\.test\.(?:ts|tsx)$/.test(entry.name)
    ) {
      return [entryPath];
    }
    return [];
  });
}

function hasUseServerDirective(sourceFile: ts.SourceFile): boolean {
  return sourceFile.statements.some(
    (statement) =>
      ts.isExpressionStatement(statement)
      && ts.isStringLiteral(statement.expression)
      && statement.expression.text === "use server",
  );
}

function isRuntimeExport(statement: ts.Statement): boolean {
  if (ts.isExportDeclaration(statement)) {
    if (statement.isTypeOnly) {
      return false;
    }
    return !(
      statement.exportClause
      && ts.isNamedExports(statement.exportClause)
      && statement.exportClause.elements.every((element) => element.isTypeOnly)
    );
  }
  if (ts.isExportAssignment(statement)) {
    return true;
  }
  return hasModifier(statement, ts.SyntaxKind.ExportKeyword)
    && !ts.isInterfaceDeclaration(statement)
    && !ts.isTypeAliasDeclaration(statement);
}

function isAsyncFunctionExport(statement: ts.Statement): boolean {
  if (ts.isFunctionDeclaration(statement)) {
    return hasModifier(statement, ts.SyntaxKind.AsyncKeyword);
  }
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.every((declaration) => {
      const initializer = declaration.initializer;
      return Boolean(
        initializer
        && (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))
        && hasModifier(initializer, ts.SyntaxKind.AsyncKeyword),
      );
    });
  }
  if (ts.isExportAssignment(statement)) {
    const expression = statement.expression;
    return (
      (ts.isArrowFunction(expression) || ts.isFunctionExpression(expression))
      && hasModifier(expression, ts.SyntaxKind.AsyncKeyword)
    );
  }
  return false;
}

function hasModifier(
  node: ts.Node,
  modifier: ts.SyntaxKind.ExportKeyword | ts.SyntaxKind.AsyncKeyword,
): boolean {
  return Boolean(
    ts.canHaveModifiers(node)
    && ts.getModifiers(node)?.some((candidate) => candidate.kind === modifier),
  );
}
