import * as readline from 'readline';

export interface ReadlineInterface {
  question(query: string): Promise<string>;
  close(): void;
}

export function createReadlineInterface(): ReadlineInterface {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return {
    question: (query: string): Promise<string> => {
      return new Promise((resolve) => {
        rl.question(query, (answer) => {
          resolve(answer);
        });
      });
    },
    close: () => {
      rl.close();
    }
  };
} 