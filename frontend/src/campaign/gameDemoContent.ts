import type { CodeFillItem, DropZone, GameItem, MCQ, OrderItem } from '@/types/campaign'

/** Everyday samples explain the controls without revealing Campaign exercises. */
export const demoMatches: GameItem[] = [
  { id: 'apple', label: 'Apple', color: '#e87070' },
  { id: 'carrot', label: 'Carrot', color: '#efaa58' },
]
export const demoZones: DropZone[] = [
  { id: 'fruit', label: 'Fruit', accepted: 'apple' },
  { id: 'vegetable', label: 'Vegetable', accepted: 'carrot' },
]
export const demoOrder: OrderItem[] = [
  { id: 'wash', label: 'Wash the fruit', correct_order: 1 },
  { id: 'pack', label: 'Pack the picnic basket', correct_order: 2 },
  { id: 'enjoy', label: 'Enjoy the picnic', correct_order: 3 },
]
export const demoFill: CodeFillItem[] = [
  { id: 'picnic', language: 'text', caption: 'Control demo: fill the missing word. This sample uses everyday text.', code_lines: ['Take an umbrella when it is ___.'], answers: ['raining'], hint: 'Rain makes things wet.' },
]
export const demoQuiz: MCQ[] = [
  { id: 'picnic-drink', question: 'Which item would you drink at a picnic?', options: ['Water', 'Blanket', 'Basket'], correct: 0, explanation: 'Water is a drink.' },
]
export const demoBalloons: MCQ[] = [
  { id: 'picnic-fruit', question: 'Pop the balloon naming a fruit.', options: ['Apple', 'Chair', 'Plate'], correct: 0, explanation: 'An apple is a fruit.' },
]
