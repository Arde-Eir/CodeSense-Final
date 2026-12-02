import type { ASTNode } from '../types';

const NODE_FIELDS: Record<string, readonly string[]> = {
    Program: ['directives', 'body'], FunctionDecl: ['returnType', 'name', 'params', 'body'],
    FunctionPrototype: ['returnType', 'name', 'params'], Parameter: ['varType', 'name', 'dimensions', 'defaultValue'],
    VariableDecl: ['varType', 'name', 'dimensions', 'value'], MultipleVariableDecl: ['declarations'],
    Integer: ['value'], Float: ['value'], Literal: ['value'], Char: ['value'], String: ['value'], Identifier: ['name'],
    BinaryOp: ['operator', 'left', 'right'], UnaryOp: ['operator', 'operand'],
    Assignment: ['operator', 'target', 'value'], ArrayAccess: ['name', 'indices'], InitializerList: ['values'],
    FunctionCall: ['name', 'arguments'], ReturnStatement: ['value'], ExpressionStatement: ['expression'],
    IfStatement: ['condition', 'thenBranch', 'elseBranch'], WhileLoop: ['condition', 'body'],
    DoWhileLoop: ['condition', 'body'], ForLoop: ['init', 'condition', 'update', 'body'],
    RangeBasedFor: ['varType', 'name', 'range', 'body'], SwitchStatement: ['condition', 'cases'],
    Case: ['value', 'statements'], DefaultCase: ['statements'], Block: ['statements'], LoopControl: ['value'],
    CoutStatement: ['values'], CinStatement: ['targets'], GlobalAccess: ['name'],
    NewExpression: ['baseType', 'size'], DeleteStatement: ['target'], AddressOf: ['operand'], Dereference: ['operand'],
    PreIncrement: ['operand'], PostIncrement: ['operand'], PreDecrement: ['operand'], PostDecrement: ['operand'],
    CastExpression: ['targetType', 'operand'], SizeofExpression: ['value'],
    ConditionalExpression: ['condition', 'trueExpression', 'falseExpression'],
    TryStatement: ['body', 'handlers'], CatchClause: ['param', 'body'], CatchParam: ['varType', 'name'], CatchAll: [],
    ThrowStatement: ['value'], GotoStatement: ['label'], LabelStatement: ['label', 'statement'],
    Namespace: ['name'], Include: ['name'], Define: ['name', 'value'], Undef: ['name'],
    IfDef: ['name'], IfNDef: ['name'], If: ['condition'], ElIf: ['condition'], Else: [], EndIf: [],
    Defined: ['name'], MacroText: ['value'], Pragma: ['directive'], PragmaOnce: [], PragmaPack: ['value'],
    PragmaGeneric: ['value'], Error: ['message'], Warning: ['message'], Line: ['lineNumber', 'filename'],
};

const ARRAY_FIELDS = new Set(['directives', 'body', 'params', 'dimensions', 'declarations', 'indices', 'arguments', 'statements', 'thenBranch', 'elseBranch', 'cases', 'handlers']);
const TEXT_FIELDS = new Set(['name', 'varType', 'returnType', 'operator', 'baseType', 'targetType', 'label', 'message']);

/** Reject trees that the existing analysis stages cannot understand. */
export function requireAnalysisTree(value: unknown): ASTNode {
    let visited = 0;
    function visit(node: unknown, depth: number): void {
        if (++visited > 20_000 || depth > 100) throw new RangeError('The grammar produced an analysis tree exceeding 20,000 values or 100 levels.');
        if (node === null || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(child => visit(child, depth + 1)); return; }
        const record = node as Record<string, unknown>;
        if ('type' in record) {
            if (typeof record.type !== 'string' || !Object.prototype.hasOwnProperty.call(NODE_FIELDS, record.type)) {
                throw new TypeError(`Analysis rules are not implemented for tree type ${JSON.stringify(record.type)}. Grammar recognition alone cannot enable this feature.`);
            }
            for (const field of NODE_FIELDS[record.type]) {
                if (!Object.prototype.hasOwnProperty.call(record, field)) throw new TypeError(`Grammar tree ${record.type} is missing required field ${field}.`);
                const fieldValue = record[field];
                const nullable = (record.type === 'IfStatement' && field === 'elseBranch') ||
                    (record.type === 'FunctionPrototype' && field === 'body') ||
                    ((record.type === 'Parameter' || record.type === 'CatchParam') && field === 'name');
                if (nullable && fieldValue === null) continue;
                if (ARRAY_FIELDS.has(field) && !Array.isArray(fieldValue)) throw new TypeError(`Grammar tree ${record.type}.${field} must be an array.`);
                if (TEXT_FIELDS.has(field) && typeof fieldValue !== 'string') throw new TypeError(`Grammar tree ${record.type}.${field} must be text.`);
            }
            if (['Integer', 'Float'].includes(record.type) && (typeof record.value !== 'number' || !Number.isFinite(record.value))) throw new TypeError(`Grammar tree ${record.type}.value must be a finite number.`);
            if (['Char', 'String', 'MacroText'].includes(record.type) && typeof record.value !== 'string') throw new TypeError(`Grammar tree ${record.type}.value must be text.`);
            if (record.type === 'Literal' && typeof record.value !== 'boolean') throw new TypeError('Grammar tree Literal.value must be boolean.');
            if (record.type === 'InitializerList' && !Array.isArray(record.values)) throw new TypeError('Grammar tree InitializerList.values must be an array.');
        }
        for (const [key, child] of Object.entries(record)) {
            if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new TypeError(`Grammar tree contains prohibited property ${key}.`);
            visit(child, depth + 1);
        }
    }
    visit(value, 0);
    const root = value as { type?: string; body?: unknown[]; directives?: unknown[] } | null;
    if (!root || root.type !== 'Program' || !Array.isArray(root.body) || !Array.isArray(root.directives) ||
        root.body.some(node => !node || typeof node !== 'object' || !('type' in node))) {
        throw new TypeError('Grammar must return a Program with directives and typed body nodes.');
    }
    return value as ASTNode;
}
