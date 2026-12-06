import React, { useEffect, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import type { BeforeMount, OnMount } from '@monaco-editor/react';
import './CodeEditor.css';

const configureEditorScrollbars: BeforeMount = (monaco) => {
  const styles = window.getComputedStyle(document.documentElement);
  const colors: Record<string, string> = {
    'scrollbarSlider.background': styles.getPropertyValue('--scrollbar-thumb').trim(),
    'scrollbarSlider.hoverBackground': styles.getPropertyValue('--scrollbar-thumb-hover').trim(),
    'scrollbarSlider.activeBackground': styles.getPropertyValue('--scrollbar-thumb-active').trim(),
    'editorOverviewRuler.background': styles.getPropertyValue('--scrollbar-track').trim(),
    'scrollbar.shadow': '#00000000',
  };
  if (Object.values(colors).some(color => color.length === 0)) {
    throw new Error('The editor scrollbar colors could not load. Reload the page after the CodeSense stylesheet has loaded.');
  }
  for (const [name, base] of [['codesense-dark', 'vs-dark'], ['codesense-light', 'vs']] as const) {
    monaco.editor.defineTheme(name, { base, inherit: true, rules: [], colors });
  }
};

interface CodeEditorProps {
  code: string;
  onChange: (value: string) => void;
  onEditorMount?: (editor: any) => void; 
}

export const CodeEditor: React.FC<CodeEditorProps> = ({ code, onChange, onEditorMount }) => {
  const [theme, setTheme] = useState<'vs-dark' | 'light'>('vs-dark');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleSupportText = (event: Event) => {
      if (!(event instanceof CustomEvent) || typeof event.detail !== 'string') return;
      if (!containerRef.current?.contains(document.activeElement)) return;
      onChange(event.detail);
    };
    window.addEventListener('codesense:support-editor-text', handleSupportText);
    return () => window.removeEventListener('codesense:support-editor-text', handleSupportText);
  }, [onChange]);

  const handleEditorChange = (value: string | undefined) => {
    onChange(value || '');
  };

  const toggleTheme = () => {
    setTheme(prev => (prev === 'vs-dark' ? 'light' : 'vs-dark'));
  };

  const handleOnMount: OnMount = (editor) => {
    if (onEditorMount) {
      onEditorMount(editor);
    }
  };

  return (
    <div ref={containerRef} className="cs-code-editor" data-testid="source-code-editor" style={{ height: '100%', width: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ 
        padding: '5px 10px', 
        background: theme === 'vs-dark' ? '#1e1e1e' : '#f3f3f3',
        borderBottom: '1px solid #333',
        display: 'flex',
        justifyContent: 'flex-end',
        flexShrink: 0
      }}>
        <button 
          onClick={toggleTheme}
          style={{
            fontSize: '11px',
            padding: '2px 8px',
            cursor: 'pointer',
            borderRadius: '4px',
            border: '1px solid #64b5f6',
            background: 'transparent',
            color: '#64b5f6'
          }}
        >
          {theme === 'vs-dark' ? '☀ Light Mode' : '🌙 Dark Mode'}
        </button>
      </div>

      <Editor
        height="100%"
        defaultLanguage="cpp"
        theme={theme === 'vs-dark' ? 'codesense-dark' : 'codesense-light'}
        value={code}
        onChange={handleEditorChange}
        beforeMount={configureEditorScrollbars}
        onMount={handleOnMount}
        options={{
          fontSize: 14,
          minimap: { enabled: false },
          automaticLayout: true,
          scrollBeyondLastLine: false,
          scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: false },
          lineNumbers: 'on',
          padding: { top: 10 }
        }}
      />
    </div>
  );
};
