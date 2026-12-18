export const DIALECTS = {
  c: {
    id: 'c',
    name: 'C',
    monacoLang: 'c',
    fileName: 'main.c',
    badge: 'C99 / GCC',
  },
  cpp: {
    id: 'cpp',
    name: 'C++',
    monacoLang: 'cpp',
    fileName: 'main.cpp',
    badge: 'C++17 / G++',
  },
  java: {
    id: 'java',
    name: 'Java',
    monacoLang: 'java',
    fileName: 'Main.java',
    badge: 'JDK / Java',
  },
};

export const PRESETS = {
  c: [
    {
      id: 'c-opt',
      name: 'Basic Addition',
      description: 'Adds two integers and prints the sum.',
      code: `#include <stdio.h>

int main() {
    int a = 10;
    int b = 5;
    int sum = a + b;
    printf("Sum = %d\\n", sum);
    return 0;
}`,
    },
    {
      id: 'c-loops',
      name: 'Arithmetic Operations',
      description: 'Tests +, -, *, and operator precedence.',
      code: `#include <stdio.h>

int main() {
    int x = 10 + 20 * 2;
    int y = x - 5;
    printf("x = %d\\n", x);
    printf("y = %d\\n", y);
    return 0;
}`,
    },
    {
      id: 'c-stdin',
      name: 'Input Addition',
      description: 'Reads two numbers and prints their sum.',
      code: `#include <stdio.h>

int main() {
    int a = 0;
    int b = 0;
    printf("Enter a: ");
    scanf("%d", &a);
    printf("Enter b: ");
    scanf("%d", &b);
    int sum = a + b;
    printf("Sum = %d\\n", sum);
    return 0;
}`,
    },
  ],
  cpp: [
    {
      id: 'cpp-opt',
      name: 'Basic Addition',
      description: 'Adds two integers and prints the sum.',
      code: `#include <iostream>
using namespace std;

int main() {
    int a = 10;
    int b = 5;
    int sum = a + b;
    cout << "Sum = " << sum << endl;
    return 0;
}`,
    },
    {
      id: 'cpp-loops',
      name: 'Arithmetic Operations',
      description: 'Tests +, -, *, and operator precedence.',
      code: `#include <iostream>
using namespace std;

int main() {
    int x = 10 + 20 * 2;
    int y = x - 5;
    cout << "x = " << x << endl;
    cout << "y = " << y << endl;
    return 0;
}`,
    },
    {
      id: 'cpp-stdin',
      name: 'Input Addition',
      description: 'Reads two numbers and prints their sum.',
      code: `#include <iostream>
using namespace std;

int main() {
    int a = 0;
    int b = 0;
    cout << "Enter a: ";
    cin >> a;
    cout << "Enter b: ";
    cin >> b;
    int sum = a + b;
    cout << "Sum = " << sum << endl;
    return 0;
}`,
    },
  ],
  java: [
    {
      id: 'java-opt',
      name: 'Basic Addition',
      description: 'Adds two integers and prints the sum.',
      code: `public class Main {
    public static void main(String[] args) {
        int a = 10;
        int b = 5;
        int sum = a + b;
        System.out.println("Sum = " + sum);
    }
}`,
    },
    {
      id: 'java-loops',
      name: 'Arithmetic Operations',
      description: 'Tests +, -, *, and operator precedence.',
      code: `public class Main {
    public static void main(String[] args) {
        int x = 10 + 20 * 2;
        int y = x - 5;
        System.out.println("x = " + x);
        System.out.println("y = " + y);
    }
}`,
    },
    {
      id: 'java-stdin',
      name: 'Input Addition',
      description: 'Reads two numbers and prints their sum.',
      code: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        System.out.print("Enter a: ");
        int a = sc.nextInt();
        System.out.print("Enter b: ");
        int b = sc.nextInt();
        int sum = a + b;
        System.out.println("Sum = " + sum);
    }
}`,
    },
  ],
};