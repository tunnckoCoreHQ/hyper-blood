// What `bench/memory/main.blood` cannot do itself. Nothing here leaves a copy of a key, or overwrites the stack that
// the search reads.
#include <signal.h>
#include <stddef.h>
#include <stdint.h>
#include <sys/syscall.h>
#include <sys/uio.h>

static __attribute__((always_inline)) inline long call_kernel(long number, long a, long b, long c) {
    long result;
    __asm__ volatile("syscall" : "=a"(result) : "a"(number), "D"(a), "S"(b), "d"(c) : "rcx", "r11", "memory");
    return result;
}

// Fills `out` from the standard input.
__attribute__((noinline)) void memory_read(uint8_t *out, size_t len) {
    for (size_t at = 0; at < len;) {
        long got = call_kernel(SYS_read, 0, (long)(out + at), (long)(len - at));
        if (got <= 0) return;
        at += (size_t)got;
    }
}

__attribute__((noinline)) void memory_wipe(volatile uint8_t *bytes, size_t len) {
    for (size_t i = 0; i < len; i++) bytes[i] = 0;
}

// Leaves a copy on the stack, which the search has to find.
__attribute__((noinline)) void memory_leak(const uint8_t *bytes, size_t len) {
    volatile uint8_t copy[8192];
    for (size_t i = 0; i < len && i < sizeof(copy); i++) copy[i] = bytes[i];
}

// Says what ran and gives the token, then stops until the search is done.
__attribute__((noinline)) void memory_stop(const uint8_t *after, size_t after_len, const uint8_t *token, size_t token_len) {
    static struct iovec parts[4];
    static uintptr_t stack;
    static char newline = '\n';
    stack = (uintptr_t)__builtin_frame_address(0);
    parts[0] = (struct iovec){&stack, sizeof(stack)};
    parts[1] = (struct iovec){(void *)after, after_len};
    parts[2] = (struct iovec){&newline, 1};
    parts[3] = (struct iovec){(void *)token, token_len};
    call_kernel(SYS_writev, 1, (long)parts, 4);
    call_kernel(SYS_kill, call_kernel(SYS_getpid, 0, 0, 0), SIGSTOP, 0);
}
