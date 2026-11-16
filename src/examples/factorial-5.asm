; factorial de 5 = 120
        LDA #1
        STA res
        LDA #5
        STA n
bucle:  LDA n
        JZ fin
        MUL res
        STA res
        LDA n
        SUB #1
        STA n
        JMP bucle
fin:    LDA res
        HLT
res:    .word 0
n:      .word 0
