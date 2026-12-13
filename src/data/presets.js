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
      name: 'Optimization Showcase',
      description: 'Demonstrates constant folding, copy propagation, and dead-code elimination.',
      code: `#include <stdio.h>

int main() {
    // Constant expression folded at compile time (Phase 5)
    int base = 10 + 20 * 2;
    int bonus = (100 - 40) / 3;
    int result = base + bonus;

    // Redundant copy propagated directly
    int copy = result;

    // Dead variables eliminated by Phase 5 optimizer
    int unused = 999 * 42;
    int deadFlag = 1 + 2;

    printf("Chronos C Compiler Ready!\\n");
    printf("base = %d, result = %d\\n", base, copy);
    return 0;
}`,
    },
    {
      id: 'c-loops',
      name: 'Loops & Conditionals',
      description: 'Computes array sum, average, and factorial using for/while and if/else.',
      code: `#include <stdio.h>

int factorial(int n) {
    int ans = 1;
    int k = 2;
    while (k <= n) {
        ans = ans * k;
        k++;
    }
    return ans;
}

int main() {
    int scores[5] = {84, 92, 76, 88, 95};
    int sum = 0;

    for (int i = 0; i < 5; i++) {
        sum += scores[i];
    }

    int avg = sum / 5;
    printf("Total Score: %d\\n", sum);
    printf("Average: %d\\n", avg);

    if (avg >= 85) {
        printf("Grade: A (Distinction)\\n");
    } else {
        printf("Grade: B (Pass)\\n");
    }

    printf("5! = %d\\n", factorial(5));
    return 0;
}`,
    },
    {
      id: 'c-stdin',
      name: 'User Input (stdin) Demo',
      description: 'Prompts interactively in the terminal and reads integers via scanf().',
      code: `#include <stdio.h>

int main() {
    int a = 0;
    int b = 0;

    printf("Enter first integer: ");
    scanf("%d", &a);
    printf("Enter second integer: ");
    scanf("%d", &b);

    int sum = a + b;
    int product = a * b;

    printf("You entered: %d and %d\\n", a, b);
    printf("Sum = %d\\n", sum);
    printf("Product = %d\\n", product);

    if (a > b) {
        printf("Larger value: %d\\n", a);
    } else {
        printf("Larger value: %d\\n", b);
    }
    return 0;
}`,
    },
  ],
  cpp: [
    {
      id: 'cpp-opt',
      name: 'Optimization Showcase',
      description: 'Demonstrates constant folding, copy propagation, and dead-code removal in C++.',
      code: `#include <iostream>
using namespace std;

int main() {
    int base = 10 + 20 * 2;
    int bonus = (100 - 40) / 3;
    int total = base + bonus;

    int aliasTotal = total;
    int deadVar = 404 * 2;

    cout << "Chronos C++ Compiler Ready!" << endl;
    cout << "base = " << base << ", total = " << aliasTotal << endl;
    return 0;
}`,
    },
    {
      id: 'cpp-loops',
      name: 'Loops & Conditionals',
      description: 'Uses array iteration, while loops, and helper functions with cout.',
      code: `#include <iostream>
using namespace std;

int power(int base, int exp) {
    int res = 1;
    int i = 0;
    while (i < exp) {
        res *= base;
        i++;
    }
    return res;
}

int main() {
    int values[4] = {3, 6, 9, 12};
    int sum = 0;

    for (int i = 0; i < 4; i++) {
        sum += values[i];
    }

    cout << "Array Sum: " << sum << endl;
    if (sum > 25) {
        cout << "Status: Threshold Exceeded" << endl;
    } else {
        cout << "Status: Normal" << endl;
    }
    cout << "2^5 = " << power(2, 5) << endl;
    return 0;
}`,
    },
    {
      id: 'cpp-stdin',
      name: 'User Input (stdin) Demo',
      description: 'Prompts interactively in the terminal and reads values via cin >>.',
      code: `#include <iostream>
using namespace std;

int main() {
    int width = 0;
    int height = 0;

    cout << "Enter width: ";
    cin >> width;
    cout << "Enter height: ";
    cin >> height;

    int area = width * height;
    int perimeter = 2 * (width + height);

    cout << "Rectangle: " << width << " x " << height << endl;
    cout << "Area = " << area << endl;
    cout << "Perimeter = " << perimeter << endl;
    return 0;
}`,
    },
  ],
  java: [
    {
      id: 'java-opt',
      name: 'Optimization Showcase',
      description: 'Demonstrates constant folding, copy propagation, and dead-code removal in Java.',
      code: `public class Main {
    public static void main(String[] args) {
        int base = 10 + 20 * 2;
        int bonus = (100 - 40) / 3;
        int score = base + bonus;

        int forwarded = score;
        int unusedVal = 77 * 3;

        System.out.println("Chronos Java Compiler Ready!");
        System.out.println("base = " + base);
        System.out.println("score = " + forwarded);
    }
}`,
    },
    {
      id: 'java-loops',
      name: 'Loops & Conditionals',
      description: 'Computes array totals, factorial, and conditional classification in Java.',
      code: `public class Main {
    public static int factorial(int n) {
        int result = 1;
        for (int i = 2; i <= n; i++) {
            result = result * i;
        }
        return result;
    }

    public static void main(String[] args) {
        int[] nums = {10, 20, 30, 40};
        int sum = 0;

        for (int i = 0; i < 4; i++) {
            sum += nums[i];
        }

        System.out.println("Sum = " + sum);
        if (sum >= 100) {
            System.out.println("Century Reached!");
        } else {
            System.out.println("Below Century");
        }
        System.out.println("Factorial(5) = " + factorial(5));
    }
}`,
    },
    {
      id: 'java-stdin',
      name: 'User Input (stdin) Demo',
      description: 'Prompts interactively in the terminal and reads integers via Scanner.',
      code: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);

        System.out.print("Enter first integer: ");
        int x = sc.nextInt();
        System.out.print("Enter second integer: ");
        int y = sc.nextInt();

        int sum = x + y;
        int diff = x - y;

        System.out.println("Received: x = " + x + ", y = " + y);
        System.out.println("Sum = " + sum);
        System.out.println("Difference = " + diff);
    }
}`,
    },
  ],
};
