export const DIALECTS = {
  c: {
    id: 'c',
    name: 'C',
    monacoLang: 'c',
    fileName: 'main.c',
    badge: 'C11',
  },
  cpp: {
    id: 'cpp',
    name: 'C++',
    monacoLang: 'cpp',
    fileName: 'main.cpp',
    badge: 'C++17',
  },
  java: {
    id: 'java',
    name: 'Java',
    monacoLang: 'java',
    fileName: 'Main.java',
    badge: 'Java 17',
  },
};

export const PRESETS = {
  c: [
    {
      id: 'c-opt',
      name: 'Hello & Optimization',
      description: 'Demonstrates constant folding, copy propagation, and dead-code elimination.',
      defaultStdin: '',
      code: `#include <stdio.h>

int main() {
    // Constant expression folded at compile time (Phase 5)
    int base = 10 + 20 * 2;
    int bonus = (100 - 40) / 3;
    int result = base + bonus;

    // Redundant copy propagated to direct value
    int copy = result;

    // Dead variable eliminated by Phase 5 optimizer
    int unused = 999 * 42;
    int deadFlag = 1 + 2;

    printf("Chronos C Compiler Ready!\\n");
    printf("Computed Result: %d\\n", copy);
    return 0;
}`,
    },
    {
      id: 'c-loops',
      name: 'Loops & Arrays',
      description: 'Computes array sum, average, and classification using loops and branches.',
      defaultStdin: '',
      code: `#include <stdio.h>

int main() {
    int scores[5] = {84, 92, 76, 88, 95};
    int sum = 0;
    int maxScore = scores[0];

    for (int i = 0; i < 5; i++) {
        sum += scores[i];
        if (scores[i] > maxScore) {
            maxScore = scores[i];
        }
    }

    double average = sum / 5.0;
    printf("Total Score: %d\\n", sum);
    printf("Average: %.2f\\n", average);
    printf("Highest: %d\\n", maxScore);

    if (average >= 90.0) {
        printf("Standing: Distinction\\n");
    } else if (average >= 80.0) {
        printf("Standing: Honors\\n");
    } else {
        printf("Standing: Standard\\n");
    }
    return 0;
}`,
    },
    {
      id: 'c-func',
      name: 'Functions & Input',
      description: 'Reads N from stdin and computes factorial recursively.',
      defaultStdin: '6\n',
      code: `#include <stdio.h>

int factorial(int n) {
    if (n <= 1) {
        return 1;
    }
    return n * factorial(n - 1);
}

int main() {
    int n;
    scanf("%d", &n);

    if (n < 0) {
        printf("Factorial undefined for negative input: %d\\n", n);
        return 0;
    }

    int ans = factorial(n);
    printf("factorial(%d) = %d\\n", n, ans);
    return 0;
}`,
    },
    {
      id: 'c-algo',
      name: 'Algorithms & Recursion',
      description: 'Tests recursion below main(), pointers, struct, 2D arrays, switch, do-while, and math.h.',
      defaultStdin: '',
      code: `#include <stdio.h>
#include <math.h>

struct Point {
    int x;
    int y;
};

void swapInts(int *a, int *b) {
    int temp = *a;
    *a = *b;
    *b = temp;
}

int main() {
    int x = 3, y = 4;
    swapInts(&x, &y);

    struct Point p;
    p.x = x;
    p.y = y;

    double dist = sqrt(pow(p.x, 2) + pow(p.y, 2));
    printf("Swapped Point: (%d, %d) | Distance: %.2f\\n", p.x, p.y, dist);

    int grid[2][3] = {{1, 2, 3}, {4, 5, 6}};
    int total = 0;
    int r = 0;
    do {
        for (int c = 0; c < 3; c++) {
            total += grid[r][c];
        }
        r++;
    } while (r < 2);

    printf("2D Grid Sum: %d\\n", total);
    printf("fib(7) = %d\\n", fibonacci(7));

    switch (total) {
        case 21:
            printf("Switch Check: Exact 21\\n");
            break;
        default:
            printf("Switch Check: Other\\n");
    }
    return 0;
}

int fibonacci(int n) {
    if (n <= 1) return n;
    return fibonacci(n - 1) + fibonacci(n - 2);
}`,
    },
  ],
  cpp: [
    {
      id: 'cpp-opt',
      name: 'Hello & Optimization',
      description: 'Demonstrates constant folding, copy propagation, and dead-code elimination.',
      defaultStdin: '',
      code: `#include <iostream>
using namespace std;

int main() {
    // Constant expression folded at compile time (Phase 5)
    int result = 10 + 20 * 2;
    int offset = 5 * 4 - 2;
    int total = result + offset;

    // Redundant copy propagated cleanly
    int finalCopy = total;

    // Unused variables stripped by dead-code elimination
    int unused = 1234 + 5678;
    int tempDead = unused * 2;

    cout << "Chronos C++ Observatory" << endl;
    cout << "Final Value: " << finalCopy << endl;
    return 0;
}`,
    },
    {
      id: 'cpp-loops',
      name: 'Loops & Arrays',
      description: 'Computes array totals, average, and parity counts with C++ streams.',
      defaultStdin: '',
      code: `#include <iostream>
using namespace std;

int main() {
    int values[] = {12, 25, 38, 41, 54};
    int sum = 0;
    int evens = 0;

    for (int i = 0; i < 5; i++) {
        sum += values[i];
        if (values[i] % 2 == 0) {
            evens++;
        }
    }

    double avg = sum / 5.0;
    cout << "Sum = " << sum << endl;
    cout << "Average = " << avg << endl;
    cout << "Even Count = " << evens << endl;

    if (avg > 30.0) {
        cout << "Status: Above Threshold" << endl;
    } else {
        cout << "Status: Below Threshold" << endl;
    }
    return 0;
}`,
    },
    {
      id: 'cpp-func',
      name: 'Functions & Input',
      description: 'Reads two numbers via cin and evaluates a grade helper function.',
      defaultStdin: '87 95\n',
      code: `#include <iostream>
using namespace std;

double computeAverage(int a, int b) {
    return (a + b) / 2.0;
}

int main() {
    int exam1, exam2;
    cin >> exam1 >> exam2;

    double avg = computeAverage(exam1, exam2);
    cout << "Scores: " << exam1 << " and " << exam2 << endl;
    cout << "Weighted Mean: " << avg << endl;

    if (avg >= 90.0) {
        cout << "Grade: A" << endl;
    } else if (avg >= 80.0) {
        cout << "Grade: B" << endl;
    } else {
        cout << "Grade: C" << endl;
    }
    return 0;
}`,
    },
    {
      id: 'cpp-algo',
      name: 'Algorithms & Recursion',
      description: 'Tests vector, references, struct, recursion below main(), 2D arrays, and std math.',
      defaultStdin: '',
      code: `#include <iostream>
#include <vector>
#include <cmath>
using namespace std;

struct Box {
    int w;
    int h;
};

void swapRef(int &a, int &b) {
    int tmp = a;
    a = b;
    b = tmp;
}

int main() {
    int a = 10, b = 25;
    swapRef(a, b);
    cout << "After swapRef: " << a << ", " << b << endl;

    Box box;
    box.w = 6;
    box.h = 8;
    double diag = std::sqrt(std::pow(box.w, 2) + std::pow(box.h, 2));
    cout << "Box Diagonal: " << diag << endl;

    vector<int> nums = {5, 12, 3};
    nums.push_back(9);
    int vSum = 0;
    for (int i = 0; i < nums.size(); i++) {
        vSum += nums[i];
    }
    cout << "Vector Sum (" << nums.size() << " items): " << vSum << endl;
    cout << "fib(6) = " << fibonacci(6) << endl;
    return 0;
}

int fibonacci(int n) {
    return n <= 1 ? n : fibonacci(n - 1) + fibonacci(n - 2);
}`,
    },
  ],
  java: [
    {
      id: 'java-opt',
      name: 'Hello & Optimization',
      description: 'Demonstrates constant folding, copy propagation, and dead-code elimination.',
      defaultStdin: '',
      code: `public class Main {
    public static void main(String[] args) {
        // Constant expression folded at compile time (Phase 5)
        int result = 10 + 20 * 2;
        int bonus = 15 * 2;
        int combined = result + bonus;

        // Redundant copy propagated directly
        int copy = combined;

        // Dead variable eliminated by Phase 5 optimizer
        int unused = 9999;
        int wasted = unused + 100;

        System.out.println("Chronos Java Compiler Active");
        System.out.println("Optimized Output: " + copy);
    }
}`,
    },
    {
      id: 'java-loops',
      name: 'Loops & Arrays',
      description: 'Processes an integer array using a for loop and conditional grading.',
      defaultStdin: '',
      code: `public class Main {
    public static void main(String[] args) {
        int[] marks = {78, 85, 91, 66, 94};
        int total = 0;
        int passed = 0;

        for (int i = 0; i < marks.length; i++) {
            total += marks[i];
            if (marks[i] >= 75) {
                passed++;
            }
        }

        double average = total / 5.0;
        System.out.println("Total Marks: " + total);
        System.out.println("Average: " + average);
        System.out.println("Passed Subjects: " + passed);

        if (average >= 85.0) {
            System.out.println("Result: Honor Roll");
        } else {
            System.out.println("Result: Satisfactory");
        }
    }
}`,
    },
    {
      id: 'java-func',
      name: 'Functions & Input',
      description: 'Uses Scanner for stdin and calls a static factorial helper method.',
      defaultStdin: '5\n',
      code: `import java.util.Scanner;

public class Main {
    public static int factorial(int n) {
        int acc = 1;
        for (int i = 2; i <= n; i++) {
            acc *= i;
        }
        return acc;
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();

        int fact = factorial(n);
        System.out.println("Input n = " + n);
        System.out.println("factorial(" + n + ") = " + fact);
    }
}`,
    },
    {
      id: 'java-algo',
      name: 'Algorithms & Recursion',
      description: 'Tests custom class methods, 2D arrays, recursion below main(), Math, and String.',
      defaultStdin: '',
      code: `class Counter {
    int count;

    Counter(int start) {
        this.count = start;
    }

    void add(int delta) {
        this.count += delta;
    }
}

public class Main {
    public static void main(String[] args) {
        Counter counter = new Counter(10);
        counter.add(15);

        String title = "Chronos";
        System.out.println(title.toUpperCase() + " Len=" + title.length());

        int[][] grid = {{2, 4}, {6, 8}};
        int sum = 0;
        for (int i = 0; i < grid.length; i++) {
            for (int j = 0; j < grid[i].length; j++) {
                sum += grid[i][j];
            }
        }

        int peak = Math.max(counter.count, sum);
        double root = Math.sqrt(16);
        System.out.println("Counter=" + counter.count + " GridSum=" + sum + " Peak=" + peak);
        System.out.println("sqrt(16)=" + root + " fib(7)=" + fibonacci(7));
    }

    public static int fibonacci(int n) {
        if (n <= 1) return n;
        return fibonacci(n - 1) + fibonacci(n - 2);
    }
}`,
    },
  ],
};
